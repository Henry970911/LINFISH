using LinfishAppcation.Data;
using LinfishAppcation.Dtos;
using LinfishAppcation.Entities;
using LinfishAppcation.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;
using System.Net.Mail;

namespace LinfishAppcation.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(
    AppDbContext dbContext,
    IPasswordHasher<Member> passwordHasher,
    JwtTokenService tokenService,
    RefreshTokenService refreshTokenService,
    IOptions<AuthOptions> authOptions,
    IWebHostEnvironment environment) : ControllerBase
{
    private readonly AuthOptions auth = authOptions.Value;
    private static readonly Member DummyMember = new();
    private static readonly string DummyPasswordHash = new PasswordHasher<Member>().HashPassword(DummyMember, "not-a-real-account-password");

    [HttpPost("register"), EnableRateLimiting("auth"), RequestSizeLimit(8192)]
    public async Task<ActionResult<RegisterResponse>> Register(
        RegisterRequest request,
        CancellationToken cancellationToken)
    {
        var name = request.Name?.Trim() ?? string.Empty;
        var email = NormalizeEmail(request.Email);
        var phone = request.Phone?.Trim();

        if (name.Length is < 1 or > 100)
        {
            return BadRequest(new
            {
                code = "invalid_name",
                message = "姓名必須介於 1 到 100 個字元。"
            });
        }

        if (string.IsNullOrWhiteSpace(phone) || phone.Length > 30 || phone.Any(char.IsControl))
        {
            return BadRequest(new { code = "invalid_phone", message = "請輸入有效的電話號碼，最多 30 個字元。" });
        }

        if (email.Length > 320 || !MailAddress.TryCreate(email, out _))
        {
            return BadRequest(new
            {
                code = "invalid_email",
                message = "Email 格式不正確。"
            });
        }

        if (!PasswordPolicy.IsValid(request.Password))
        {
            return BadRequest(new
            {
                code = "invalid_password",
                message = PasswordPolicy.Message
            });
        }

        var emailExists = await dbContext.Members
            .AsNoTracking()
            .AnyAsync(
                member => member.UserEmail != null
                    && member.UserEmail.ToLower() == email,
                cancellationToken);

        if (emailExists)
        {
            return Conflict(new
            {
                code = "email_exists",
                message = "這個 Email 已經申請過會員，請直接登入。"
            });
        }

        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
        if (!string.IsNullOrEmpty(phone))
        {
            /// Serialize registrations for the same phone number until the insert commits.
            await dbContext.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({"register-phone:" + phone}, 0))", cancellationToken);
            if (await dbContext.Members.AsNoTracking().AnyAsync(
                item => item.UserPhone != null && item.UserPhone.Trim() == phone, cancellationToken))
            {
                return Conflict(new { code = "phone_exists", message = "這個電話號碼已經申請過會員，請直接登入。" });
            }
        }

        var member = new Member
        {
            Id = Guid.NewGuid(),
            UserNo = await NextMemberNumber(cancellationToken),
            UserName = name,
            UserEmail = email,
            UserPhone = string.IsNullOrEmpty(phone) ? null : phone,
            MemberTier = "Regular",
            Status = 1,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        /// PasswordHasher 使用 PBKDF2、隨機 Salt 與版本化格式。
        /// ogcusr.usr_pass 永遠只保存不可逆雜湊，不保存或記錄明碼密碼。
        member.PasswordHash = passwordHasher.HashPassword(
            member,
            request.Password!);

        dbContext.Members.Add(member);

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation
            })
        {
            return Conflict(new
            {
                code = "email_exists",
                message = "這個 Email 已經申請過會員，請直接登入。"
            });
        }

        /// 註冊只建立會員，不核發 JWT 或 Refresh Token。
        /// 使用者必須回到登入頁再次輸入帳密，成功後才建立 Session。
        return Ok(new RegisterResponse("會員註冊成功，請使用剛才設定的帳號密碼登入。", ToDto(member)));
    }

    [HttpPost("login"), EnableRateLimiting("auth"), RequestSizeLimit(8192)]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var email = NormalizeEmail(request.Email);

        if (string.IsNullOrWhiteSpace(email) || email.Length > 320 || string.IsNullOrEmpty(request.Password) || request.Password.Length > 128)
        {
            return Unauthorized(InvalidCredentials());
        }

        var member = await dbContext.Members.SingleOrDefaultAsync(item => item.UserEmail != null && item.UserEmail.ToLower() == email, cancellationToken);

        // Do the same expensive password verification for unknown or disabled
        // accounts so response timing does not trivially reveal membership.
        var canLogin = CanLogin(member);
        var verification = passwordHasher.VerifyHashedPassword(
            canLogin ? member! : DummyMember,
            canLogin ? member!.PasswordHash! : DummyPasswordHash,
            request.Password);

        if (member is null || !canLogin || verification == PasswordVerificationResult.Failed)
        {
            return Unauthorized(InvalidCredentials());
        }

        if (verification == PasswordVerificationResult.SuccessRehashNeeded)
        {
            member.PasswordHash = passwordHasher.HashPassword(member, request.Password);

            member.UpdatedAt = DateTime.UtcNow;
        }

        var now = DateTime.UtcNow;

        var session = new AuthSession
        {
            Id = Guid.NewGuid(),
            MemberId = member.Id,
            CreatedAt = now,
            LastSeenAt = now,
            AbsoluteExpiresAt = now.AddHours(auth.AbsoluteTimeoutHours),
            IpAddress = Limit(Request.HttpContext.Connection.RemoteIpAddress?.ToString(), 45),
            UserAgent = Limit(Request.Headers.UserAgent.ToString(), 500)
        };

        /// 明碼 Refresh Token 只寫入 HttpOnly Cookie；資料庫只保存雜湊。
        var refreshToken = refreshTokenService.Create(session.Id);

        session.RefreshTokenHash = refreshToken.Hash;

        dbContext.AuthSessions.Add(session);

        dbContext.LoginRecords.Add(new LoginRecord
        {
            UserNo = member.UserNo,
            Email = email,
            LoggedInAt = now
        });

        await dbContext.SaveChangesAsync(cancellationToken);

        WriteRefreshCookie(refreshToken.CookieValue);

        return Ok(CreateAuthResponse(member, session));
    }

    [HttpPost("refresh"), EnableRateLimiting("session")]
    public async Task<ActionResult<AuthResponse>> Refresh(CancellationToken cancellationToken)
    {
        var cookieValue = Request.Cookies[auth.RefreshCookieName];

        if (!refreshTokenService.TryGetSessionId(cookieValue, out var sessionId))
        {
            ClearRefreshCookie();

            return Unauthorized(SessionExpired());
        }

        // Serialize refresh and logout for the same session. Otherwise two requests
        // can both accept the same refresh token before either rotation commits.
        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
        await dbContext.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM cmbase.ogcsession WHERE id={sessionId} FOR UPDATE", cancellationToken);
        var session = await dbContext.AuthSessions.Include(item => item.Member).SingleOrDefaultAsync(item => item.Id == sessionId, cancellationToken);

        var now = DateTime.UtcNow;

        var idleExpired = session is not null && session.LastSeenAt.AddMinutes(auth.IdleTimeoutMinutes) <= now;

        var absoluteExpired = session is not null && session.AbsoluteExpiresAt <= now;

        if (session is null || session.RevokedAt is not null || idleExpired || absoluteExpired || !CanLogin(session.Member))
        {
            await RevokeIfActive(session, now, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            ClearRefreshCookie();
            return Unauthorized(SessionExpired());
        }

        /// 雜湊不相符代表舊 Token 被重複使用或 Cookie 遭竄改。
        /// 為避免遭竊 Token 持續刷新，立即撤銷整個 Session。
        if (cookieValue is null || !refreshTokenService.Verify(cookieValue, session.RefreshTokenHash))
        {
            session.RevokedAt = now;

            await dbContext.SaveChangesAsync(cancellationToken);

            await transaction.CommitAsync(cancellationToken);

            ClearRefreshCookie();

            return Unauthorized(SessionExpired());
        }

        /// Refresh Token Rotation：每次刷新都換發新 Token，舊 Token 立即失效。
        var rotatedToken = refreshTokenService.Create(session.Id);
        session.RefreshTokenHash = rotatedToken.Hash;
        session.LastSeenAt = now;

        await dbContext.SaveChangesAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);

        WriteRefreshCookie(rotatedToken.CookieValue);

        return Ok(CreateAuthResponse(session.Member, session));
    }

    [HttpPost("logout"), EnableRateLimiting("session")]
    public async Task<IActionResult> Logout(CancellationToken cancellationToken)
    {
        var cookieValue = Request.Cookies[auth.RefreshCookieName];

        if (refreshTokenService.TryGetSessionId(cookieValue, out var sessionId))
        {
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            await dbContext.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM cmbase.ogcsession WHERE id={sessionId} FOR UPDATE", cancellationToken);
            var session = await dbContext.AuthSessions.SingleOrDefaultAsync(item => item.Id == sessionId, cancellationToken);

            if (session is not null && session.RevokedAt is null && cookieValue is not null && refreshTokenService.Verify(cookieValue, session.RefreshTokenHash))
            {
                /// 後端撤銷是正式登出的關鍵，不能只刪除前端資料。
                session.RevokedAt = DateTime.UtcNow;
                await dbContext.SaveChangesAsync(cancellationToken);
            }
            await transaction.CommitAsync(cancellationToken);
        }

        ClearRefreshCookie();

        return NoContent();
    }

    private AuthResponse CreateAuthResponse(Member member, AuthSession session)
    {
        var token = tokenService.Create(member, session.Id);

        return new AuthResponse(token.AccessToken, token.ExpiresAt, session.AbsoluteExpiresAt, auth.IdleTimeoutMinutes, ToDto(member));
    }

    private void WriteRefreshCookie(string cookieValue)
    {
        Response.Cookies.Append(auth.RefreshCookieName, cookieValue, CreateCookieOptions());
    }

    private void ClearRefreshCookie()
    {
        Response.Cookies.Delete(auth.RefreshCookieName, CreateCookieOptions());
    }

    private CookieOptions CreateCookieOptions() => new()
    {
        /// localhost 開發使用 HTTP；正式環境強制 Secure，只能經由 HTTPS 傳送。
        HttpOnly = true,
        Secure = !environment.IsDevelopment(),
        SameSite = SameSiteMode.Strict,
        Path = "/api/auth",
        IsEssential = true
    };

    private async Task RevokeIfActive(AuthSession? session, DateTime now, CancellationToken cancellationToken)
    {
        if (session is null || session.RevokedAt is not null)
        {
            return;
        }

        session.RevokedAt = now;

        await dbContext.SaveChangesAsync(cancellationToken);
    }

    private async Task<string> NextMemberNumber(CancellationToken cancellationToken)
    {
        var nextValue = await dbContext.Database
            .SqlQueryRaw<long>("select nextval('cmbase.ogcusr_usr_no_seq') as \"Value\"")
            .SingleAsync(cancellationToken);

        return $"LF{nextValue:000000}";
    }

    private static bool CanLogin(Member? member) =>
        member is not null
        && !string.IsNullOrWhiteSpace(member.PasswordHash)
        && member.Status == 1
        && member.DeleteRequestedAt is null;

    private static string NormalizeEmail(string? email) => email?.Trim().ToLowerInvariant() ?? string.Empty;

    private static string? Limit(string? value, int maximumLength) => string.IsNullOrWhiteSpace(value) ? null : value.Length <= maximumLength ? value : value[..maximumLength];

    private static object InvalidCredentials() => new
    {
        code = "invalid_credentials",
        message = "Email 或密碼不正確。"
    };

    private static object SessionExpired() => new
    {
        code = "session_expired",
        message = "登入時間已逾時，請重新登入。"
    };

    private static MemberDto ToDto(Member member) =>
        new(
            member.UserNo,
            member.UserName,
            member.UserPhone,
            member.UserEmail ?? string.Empty,
            member.MemberTier,
            member.Status,
            member.CreatedAt);
}
