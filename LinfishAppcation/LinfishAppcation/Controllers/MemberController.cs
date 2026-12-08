using LinfishAppcation.Data;
using LinfishAppcation.Dtos;
using LinfishAppcation.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace LinfishAppcation.Controllers;

[ApiController]
[Route("api/members")]
[Authorize]
public sealed class MembersController(AppDbContext dbContext, VipMembershipService vipMembership) : ControllerBase
{
    public sealed record UpdateProfileRequest(string? Name, string? Phone);

    [HttpGet("me/vip-progress")]
    public async Task<IActionResult> VipProgress(CancellationToken cancellationToken)
    {
        var subject = User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(subject, out var userId)) return Unauthorized();
        var progress = await vipMembership.GetProgressAsync(userId, cancellationToken);
        return progress is null ? NotFound() : Ok(progress);
    }

    [HttpPut("me")]
    public async Task<ActionResult<MemberDto>> UpdateMe(UpdateProfileRequest request, CancellationToken cancellationToken)
    {
        var subject = User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(subject, out var userId)) return Unauthorized();

        var name = request.Name?.Trim();
        var phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim();
        if (string.IsNullOrEmpty(name) || name.Length > 100 || name.Any(char.IsControl))
            return BadRequest(new { message = "請輸入有效的姓名，最多 100 個字元。" });
        if (phone is { Length: > 30 } || (phone?.Any(char.IsControl) ?? false))
            return BadRequest(new { message = "請輸入有效的手機號碼，最多 30 個字元。" });

        var updated = await dbContext.Members
            .Where(item => item.Id == userId && item.Status == 1 && item.DeleteRequestedAt == null)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(item => item.UserName, name)
                .SetProperty(item => item.UserPhone, phone)
                .SetProperty(item => item.UpdatedAt, DateTime.UtcNow), cancellationToken);
        if (updated == 0) return Unauthorized();

        return await GetMe(cancellationToken);
    }

    [HttpGet("me")]
    public async Task<ActionResult<MemberDto>> GetMe(
        CancellationToken cancellationToken)
    {
        var subject =
            User.FindFirstValue("sub")
            ?? User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (!Guid.TryParse(subject, out var userId))
        {
            return Unauthorized();
        }

        await vipMembership.TryRefreshAsync(cancellationToken);
        var member = await dbContext.Members
            .AsNoTracking()
            .Where(item => item.Id == userId)
            .Select(item => new MemberDto(
                item.UserNo,
                item.UserName,
                item.UserPhone,
                item.UserEmail ?? string.Empty,
                item.MemberTier,
                item.Status,
                item.CreatedAt))
            .SingleOrDefaultAsync(cancellationToken);

        if (member is null)
        {
            return NotFound(new
            {
                message = "找不到會員資料"
            });
        }

        return Ok(member);
    }
}
