using System.Security.Claims;
using LinfishAppcation.Data;
using LinfishAppcation.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LinfishAppcation.Controllers;

[ApiController, Route("api/favorites"), Authorize(Roles = "member")]
public sealed class FavoritesController(AppDbContext db, ProductImageService images) : ControllerBase
{
    private NpgsqlConnection Connection => (NpgsqlConnection)db.Database.GetDbConnection();

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var memberId)) return Unauthorized();
        await Connection.OpenAsync(ct);
        const string sql = """
            select p.id,p.product_name,c.pro_no,
                   (p.status='ACTIVE' and not p.is_deleted and c.is_active) as available,
                   (select i.object_key from cmepms.product_image i where i.product_id=p.id order by i.is_main desc,i.sort_order,i.id limit 1),
                   (select min(s.price) from cmepms.product_sku s where s.product_id=p.id and s.is_active and not s.is_deleted),
                   exists(select 1 from cmepms.product_sku s where s.product_id=p.id and s.is_active and not s.is_deleted)
            from cmepms.product_favorite f
            join cmepms.product p on p.id=f.product_id
            join cmepms.product_category c on c.id=p.category_id
            where f.member_id=@member order by f.created_at desc,p.id desc
            """;
        await using var cmd = new NpgsqlCommand(sql, Connection);
        cmd.Parameters.AddWithValue("member", memberId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var items = new List<object>();
        while (await reader.ReadAsync(ct))
            items.Add(new { productId=reader.GetInt64(0), name=reader.GetString(1), group=reader.GetString(2),
                available=reader.GetBoolean(3), image=reader.IsDBNull(4) ? null : images.ResolveUrl(reader.GetString(4)),
                price=reader.IsDBNull(5) ? (decimal?)null : reader.GetDecimal(5), hasOptions=reader.GetBoolean(6) });
        return Ok(items);
    }

    [HttpPut("{productId:long}")]
    public async Task<IActionResult> Add(long productId, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var memberId)) return Unauthorized();
        await Connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            insert into cmepms.product_favorite(member_id,product_id)
            select @member,p.id from cmepms.product p
            join cmepms.product_category c on c.id=p.category_id
            where p.id=@product and p.status='ACTIVE' and not p.is_deleted and c.is_active
            on conflict(member_id,product_id) do nothing
            returning product_id
            """, Connection);
        cmd.Parameters.AddWithValue("member", memberId);
        cmd.Parameters.AddWithValue("product", productId);
        if (await cmd.ExecuteScalarAsync(ct) is not null) return NoContent();
        // 重複加入已有收藏仍視為成功；不存在或下架的商品不能新收藏。
        await using var exists = new NpgsqlCommand("select exists(select 1 from cmepms.product_favorite where member_id=@member and product_id=@product)", Connection);
        exists.Parameters.AddWithValue("member", memberId);
        exists.Parameters.AddWithValue("product", productId);
        return (bool)(await exists.ExecuteScalarAsync(ct))! ? NoContent() : NotFound(new { message="商品已下架或不存在。" });
    }

    [HttpDelete("{productId:long}")]
    public async Task<IActionResult> Remove(long productId, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var memberId)) return Unauthorized();
        await Connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand("delete from cmepms.product_favorite where member_id=@member and product_id=@product", Connection);
        cmd.Parameters.AddWithValue("member", memberId);
        cmd.Parameters.AddWithValue("product", productId);
        await cmd.ExecuteNonQueryAsync(ct);
        return NoContent();
    }
}
