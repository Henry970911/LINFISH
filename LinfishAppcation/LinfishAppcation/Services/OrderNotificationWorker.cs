using System.Net;
using System.Net.Mail;
using LinfishAppcation.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;

namespace LinfishAppcation.Services;

public sealed class OrderNotificationWorker(IServiceScopeFactory scopes, IConfiguration config, ILogger<OrderNotificationWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var sent = await ProcessOne(stoppingToken);
                if (!sent) await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception e)
            {
                logger.LogError("Order notification worker failed: {ErrorType}", e.GetType().Name);
                await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
            }
        }
    }

    private async Task<bool> ProcessOne(CancellationToken ct)
    {
        var sender = config["PasswordReset:SenderEmail"];
        var username = config["PasswordReset:SmtpUsername"];
        var password = config["PasswordReset:SmtpPassword"];
        var host = config["PasswordReset:SmtpHost"] ?? "smtp.gmail.com";
        if (string.IsNullOrWhiteSpace(sender) || string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password)
            || !int.TryParse(config["PasswordReset:SmtpPort"] ?? "587", out var port) || port is < 1 or > 65535)
            return false;
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        var pgTx = (NpgsqlTransaction)db.Database.CurrentTransaction!.GetDbTransaction();
        await using var select = new NpgsqlCommand("select id,recipient_email,subject,body from cmepms.order_notification_outbox where sent_at is null and next_attempt_at<=now() order by id for update skip locked limit 1", conn, pgTx);
        long id; string recipient, subject, body;
        await using (var reader = await select.ExecuteReaderAsync(ct))
        {
            if (!await reader.ReadAsync(ct)) return false;
            id = reader.GetInt64(0); recipient = reader.GetString(1); subject = reader.GetString(2); body = reader.GetString(3);
        }
        var success = false;
        using var sendTimeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        sendTimeout.CancelAfter(TimeSpan.FromSeconds(15));
        try
        {
            using var mail = new MailMessage(sender, recipient) { Subject = subject, Body = body };
            using var smtp = new SmtpClient(host, port) { EnableSsl = true, Credentials = new NetworkCredential(username, password), Timeout = 10000 };
            await smtp.SendMailAsync(mail, sendTimeout.Token);
            success = true;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested && sendTimeout.IsCancellationRequested)
        {
            logger.LogWarning("Order notification delivery timed out. OutboxId: {OutboxId}", id);
        }
        catch (Exception e) when (e is SmtpException or FormatException or InvalidOperationException or ArgumentException)
        {
            logger.LogError("Order notification delivery failed. OutboxId: {OutboxId}, ErrorType: {ErrorType}", id, e.GetType().Name);
        }
        await using var update = new NpgsqlCommand(success
            ? "update cmepms.order_notification_outbox set attempts=attempts+1,sent_at=now() where id=@id"
            : "update cmepms.order_notification_outbox set attempts=attempts+1,next_attempt_at=now()+interval '15 minutes' where id=@id", conn, pgTx);
        update.Parameters.AddWithValue("id", id); await update.ExecuteNonQueryAsync(ct); await tx.CommitAsync(ct);
        return true;
    }
}
