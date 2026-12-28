using LinfishAppcation.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LinfishAppcation.Services;

// A null vip_auto_year denotes a manually assigned tier. Automatically earned VIP
// remains valid for its entire qualifying calendar year, even after a refund.
public sealed class VipMembershipService(IServiceScopeFactory scopes, ILogger<VipMembershipService> logger)
{
    public const decimal Threshold = 15000m;
    public sealed record Progress(int Year, decimal Amount, decimal Threshold);

    // Shared by tier reconciliation and the member-facing progress display.
    private const string EligibleSql = """
            with calendar as (
                select extract(year from now() at time zone 'Asia/Taipei')::integer as yr,
                       date_trunc('year', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei' as starts,
                       (date_trunc('year', now() at time zone 'Asia/Taipei') + interval '1 year') at time zone 'Asia/Taipei' as ends
            ), eligible as (
                select u.id, cal.yr,
                    coalesce(sum(greatest(0, o.total_amount - o.shipping_fee -
                        coalesce((select sum(a.refund_amount) from cmepms.after_sale a
                                  where a.order_id=o.id and a.refunded_at is not null), 0)))
                        filter (where o.id is not null), 0) as spend
                from cmbase.ogcusr u cross join calendar cal
                left join cmepms.customer c on c.customer_no=u.usr_no and lower(c.email)=lower(u.usr_mail)
                left join cmepms.orders o on o.customer_id=c.id and exists (
                    select 1 from cmepms.payment p where p.order_id=o.id and p.payment_status='PAID'
                        and p.paid_at>=cal.starts and p.paid_at<cal.ends)
                where u.mem_tier in ('Regular','VIP')
                group by u.id, cal.yr
            )
            """;

    public async Task<Progress?> GetProgressAsync(Guid memberId, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var connection = (NpgsqlConnection)db.Database.GetDbConnection();
        await connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(EligibleSql + " select yr, spend from eligible where id=@id", connection);
        cmd.Parameters.AddWithValue("id", memberId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? new Progress(reader.GetInt32(0), reader.GetDecimal(1), Threshold) : null;
    }

    public async Task RefreshAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var connection = (NpgsqlConnection)db.Database.GetDbConnection();
        await connection.OpenAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        // Serialise refreshes across application instances; the next statement then
        // sees committed payments from any earlier refresh or confirmation.
        await using (var guard = new NpgsqlCommand("select pg_advisory_xact_lock(724921603)", connection, tx))
            await guard.ExecuteNonQueryAsync(ct);
        await using var cmd = new NpgsqlCommand(EligibleSql + "\n" + """
            update cmbase.ogcusr u
               set mem_tier=case when e.spend>=@threshold then 'VIP' else 'Regular' end,
                   vip_auto_year=case when e.spend>=@threshold then e.yr else null end,
                   upd_date=now()
              from eligible e
             where u.id=e.id and (
                 (u.mem_tier='Regular' and e.spend>=@threshold)
                 or (u.mem_tier='VIP' and u.vip_auto_year is not null and u.vip_auto_year<e.yr)
             )
            """, connection, tx);
        cmd.Parameters.AddWithValue("threshold", Threshold);
        await cmd.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task TryRefreshAsync(CancellationToken ct)
    {
        try { await RefreshAsync(ct); }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // A missing migration or temporary database problem must not undo a payment.
            logger.LogError("VIP membership refresh failed: {ErrorType}", ex.GetType().Name);
        }
    }
}

public sealed class VipMembershipWorker(VipMembershipService vip) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            await vip.TryRefreshAsync(stoppingToken);
            await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken);
        }
    }
}
