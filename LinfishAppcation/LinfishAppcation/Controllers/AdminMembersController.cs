using LinfishAppcation.Data;
using LinfishAppcation.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LinfishAppcation.Controllers;

[ApiController, Route("api/admin/members"), Authorize(Roles = "admin")]
public sealed class AdminMembersController(AppDbContext db, VipMembershipService vipMembership) : ControllerBase
{
    public sealed record TierChange(string? Tier, string? ExpectedTier);
    public sealed record StatusChange(short? Status, short? ExpectedStatus);

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? q, [FromQuery] string? tier,
        [FromQuery] short? status, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        if ((q?.Length ?? 0) > 100 || tier is not (null or "Regular" or "VIP") ||
            status is not (null or 0 or 1) || page is < 1 or > 100000)
            return BadRequest(new { message = "請檢查搜尋條件。" });

        await vipMembership.TryRefreshAsync(ct);
        var query = db.Members.AsNoTracking().Where(m => m.MemberTier.ToLower() != "admin");
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = "%" + term + "%";
            query = query.Where(m => EF.Functions.ILike(m.UserNo, pattern, "\\") ||
                EF.Functions.ILike(m.UserName, pattern, "\\") ||
                (m.UserEmail != null && EF.Functions.ILike(m.UserEmail, pattern, "\\")) ||
                (m.UserPhone != null && EF.Functions.ILike(m.UserPhone, pattern, "\\")));
        }
        if (tier is not null) query = query.Where(m => m.MemberTier.ToLower() == tier.ToLower());
        if (status.HasValue) query = query.Where(m => m.Status == status.Value);
        const int pageSize = 20;
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(m => new { m.Id, m.UserNo, m.UserName, m.UserPhone, Email = m.UserEmail,
                Tier = m.MemberTier, m.Status, m.CreatedAt, DeleteRequested = m.DeleteRequestedAt != null })
            .ToListAsync(ct);
        return Ok(new { items, total, page, pageSize });
    }

    [HttpPatch("{id:guid}/tier")]
    public async Task<IActionResult> ChangeTier(Guid id, TierChange input, CancellationToken ct)
    {
        if (input.Tier is not ("Regular" or "VIP") || input.ExpectedTier is not ("Regular" or "VIP"))
            return BadRequest(new { message = "會員等級不正確。" });
        var now = DateTime.UtcNow;
        var affected = await db.Members
            .Where(m => m.Id == id && m.MemberTier == input.ExpectedTier && m.DeleteRequestedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(m => m.MemberTier, input.Tier)
                .SetProperty(m => m.VipAutoYear, (int?)null)
                .SetProperty(m => m.UpdatedAt, now), ct);
        return affected == 1 ? NoContent() : Conflict(new { message = "會員資料已變更或無法修改，請重新整理。" });
    }

    [HttpPatch("{id:guid}/status")]
    public async Task<IActionResult> ChangeStatus(Guid id, StatusChange input, CancellationToken ct)
    {
        if (input.Status is not (0 or 1) || input.ExpectedStatus is not (0 or 1) || input.Status == input.ExpectedStatus)
            return BadRequest(new { message = "會員狀態不正確。" });
        var now = DateTime.UtcNow;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var affected = await db.Members
            .Where(m => m.Id == id && (m.MemberTier == "Regular" || m.MemberTier == "VIP") &&
                m.Status == input.ExpectedStatus && m.DeleteRequestedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(m => m.Status, input.Status.Value)
                .SetProperty(m => m.UpdatedAt, now), ct);
        if (affected != 1) return Conflict(new { message = "會員資料已變更或無法修改，請重新整理。" });
        // 啟用時也撤銷舊工作階段，避免停用期間競爭產生的舊登入重新生效。
        await db.AuthSessions.Where(s => s.MemberId == id && s.RevokedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.RevokedAt, now), ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }
}
