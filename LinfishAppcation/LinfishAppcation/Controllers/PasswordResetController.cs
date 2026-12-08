using System.Net;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using LinfishAppcation.Data;
using LinfishAppcation.Entities;
using LinfishAppcation.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;

namespace LinfishAppcation.Controllers;

[ApiController, Route("api/auth"), EnableRateLimiting("auth")]
public sealed class PasswordResetController(AppDbContext db, IPasswordHasher<Member> hasher, IConfiguration config, IWebHostEnvironment environment, ILogger<PasswordResetController> logger) : ControllerBase
{
    public sealed record ForgotInput(string? Email);
    public sealed record ResetInput(string? Token, string? Password);
    private const string GenericMessage = "如果此 Email 符合會員資料，將會收到密碼重設信，請查看信箱。";

    [HttpPost("forgot-password"), RequestSizeLimit(8192)]
    public async Task<IActionResult> Forgot(ForgotInput input, CancellationToken ct)
    {
        var host = config["PasswordReset:SmtpHost"] ?? "smtp.gmail.com";
        var sender = config["PasswordReset:SenderEmail"];
        var username = config["PasswordReset:SmtpUsername"];
        var password = config["PasswordReset:SmtpPassword"];
        var frontend = config["PasswordReset:FrontendUrl"];
        if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(sender) || string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password)
            || !Uri.TryCreate(frontend, UriKind.Absolute, out var origin) || (origin.Scheme != Uri.UriSchemeHttps && !(environment.IsDevelopment() && origin.IsLoopback && origin.Scheme == Uri.UriSchemeHttp))
            || !int.TryParse(config["PasswordReset:SmtpPort"] ?? "587", out var port) || port is < 1 or > 65535)
            return StatusCode(503, new { message = "密碼重設服務尚未設定，請聯繫客服。" });

        var started = System.Diagnostics.Stopwatch.StartNew();
        var email = input.Email?.Trim().ToLowerInvariant() ?? "";
        var member = email.Length <= 320 ? await db.Members.AsNoTracking().SingleOrDefaultAsync(m => m.UserEmail != null && m.UserEmail.ToLower() == email && m.Status == 1 && m.DeleteRequestedAt == null, ct) : null;
        if (member is not null)
        {
            var conn = (NpgsqlConnection)db.Database.GetDbConnection();
            var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var pgTransaction = (NpgsqlTransaction)transaction.GetDbTransaction();
            await using var mutex = new NpgsqlCommand("select pg_advisory_xact_lock(hashtextextended(@key, 0))", conn, pgTransaction);
            mutex.Parameters.AddWithValue("key", "password-reset:" + member.Id);
            await mutex.ExecuteNonQueryAsync(ct);
            await using var command = new NpgsqlCommand("insert into cmbase.ogc_password_reset(token_hash,usr_id,created_at,expires_at) select @hash,@id,now(),now()+interval '30 minutes' where not exists (select 1 from cmbase.ogc_password_reset where usr_id=@id and created_at > now()-interval '2 minutes')", conn, pgTransaction);
            command.Parameters.AddWithValue("hash", hash); command.Parameters.AddWithValue("id", member.Id);
            var created = await command.ExecuteNonQueryAsync(ct) == 1;
            await transaction.CommitAsync(ct);
            if (created)
            {
                var link = new Uri(origin, "/reset-password#" + token).AbsoluteUri;
                try
                {
                    using var mail = new MailMessage(sender, email) { Subject = "魚軒水族館密碼重設", Body = $"請使用以下連結重設密碼，連結於 30 分鐘後失效，且只能使用一次：\n{link}\n\n若非本人操作，請忽略此信。" };
                    using var smtp = new SmtpClient(host, port) { EnableSsl = true, Credentials = new NetworkCredential(username, password), Timeout = 10000 };
                    await smtp.SendMailAsync(mail, ct);
                }
                catch (Exception ex) when (ex is SmtpException or InvalidOperationException) { logger.LogError("Password reset email failed: {ErrorType}", ex.GetType().Name); }
            }
        }
        var remaining = TimeSpan.FromSeconds(2) - started.Elapsed;
        if (remaining > TimeSpan.Zero) await Task.Delay(remaining, ct);
        return Ok(new { message = GenericMessage });
    }

    [HttpPost("reset-password"), RequestSizeLimit(8192)]
    public async Task<IActionResult> Reset(ResetInput input, CancellationToken ct)
    {
        var token = input.Token ?? "";
        if (token.Length != 64 || !token.All(Uri.IsHexDigit))
            return BadRequest(new { message = "重設連結無效或已過期，請重新申請。" });
        if (!PasswordPolicy.IsValid(input.Password))
            return BadRequest(new { message = PasswordPolicy.Message });
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token.ToUpperInvariant())));
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        await using var command = new NpgsqlCommand("update cmbase.ogc_password_reset set used_at=now() where token_hash=@hash and used_at is null and expires_at>now() returning usr_id", conn, (NpgsqlTransaction)tx.GetDbTransaction());
        command.Parameters.AddWithValue("hash", hash);
        var result = await command.ExecuteScalarAsync(ct);
        if (result is not Guid id) return BadRequest(new { message = "重設連結無效或已過期，請重新申請。" });
        var member = await db.Members.SingleOrDefaultAsync(m => m.Id == id && m.Status == 1 && m.DeleteRequestedAt == null, ct);
        if (member is null) return BadRequest(new { message = "重設連結無效或已過期，請重新申請。" });
        member.PasswordHash = hasher.HashPassword(member, input.Password!); member.UpdatedAt = DateTime.UtcNow;
        await db.AuthSessions.Where(s => s.MemberId == id && s.RevokedAt == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, DateTime.UtcNow), ct);
        await using var invalidate = new NpgsqlCommand("update cmbase.ogc_password_reset set used_at=now() where usr_id=@id and used_at is null", conn, (NpgsqlTransaction)tx.GetDbTransaction());
        invalidate.Parameters.AddWithValue("id", id); await invalidate.ExecuteNonQueryAsync(ct);
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return Ok(new { message = "密碼已重設，請使用新密碼登入。" });
    }
}
