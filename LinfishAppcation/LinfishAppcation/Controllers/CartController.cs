using System.Security.Claims;
using LinfishAppcation.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LinfishAppcation.Controllers;

[ApiController, Route("api/cart"), Authorize(Roles = "member")]
public sealed class CartController(AppDbContext db) : ControllerBase
{
    private NpgsqlConnection Connection => (NpgsqlConnection)db.Database.GetDbConnection();
    private Guid? MemberId => Guid.TryParse(User.FindFirstValue("sub"), out var id) ? id : null;
    public sealed record QuantityInput(int Quantity);

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        if (MemberId is not Guid member) return Unauthorized();
        await Connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand("select c.sku_id, s.product_id, c.quantity, s.sku_name, p.product_name from cmepms.member_cart_item c join cmepms.product_sku s on s.id=c.sku_id join cmepms.product p on p.id=s.product_id where c.member_id=@member order by c.created_at, c.sku_id", Connection);
        cmd.Parameters.AddWithValue("member", member);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        var items = new List<object>();
        while (await r.ReadAsync(ct)) items.Add(new { skuId=r.GetInt64(0), productId=r.GetInt64(1), quantity=r.GetInt32(2), skuName=r.GetString(3), productName=r.GetString(4) });
        return Ok(items);
    }

    [HttpPost("{skuId:long}")]
    public async Task<IActionResult> Add(long skuId, QuantityInput input, CancellationToken ct)
    {
        if (MemberId is not Guid member) return Unauthorized();
        if (skuId <= 0 || input.Quantity is < 1 or > 100000) return BadRequest();
        await Connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            insert into cmepms.member_cart_item(member_id,sku_id,quantity)
            select @member,s.id,@quantity from cmepms.product_sku s
            join cmepms.product p on p.id=s.product_id
            join cmepms.product_category c on c.id=p.category_id
            join cmepms.product_inventory i on i.id=s.inventory_id
            where s.id=@sku and s.is_active and not s.is_deleted and p.status='ACTIVE' and not p.is_deleted and c.is_active
              and @quantity <= coalesce(i.stock_qty / nullif(s.units_per_sale,0),0)
            on conflict(member_id,sku_id) do update set quantity=least(cmepms.member_cart_item.quantity + excluded.quantity,
                (select coalesce(i.stock_qty / nullif(s.units_per_sale,0),0) from cmepms.product_sku s join cmepms.product_inventory i on i.id=s.inventory_id where s.id=@sku)), updated_at=now()
            returning quantity
            """, Connection);
        cmd.Parameters.AddWithValue("member", member); cmd.Parameters.AddWithValue("sku", skuId); cmd.Parameters.AddWithValue("quantity", input.Quantity);
        var result = await cmd.ExecuteScalarAsync(ct);
        return result is int quantity ? Ok(new { quantity }) : Conflict(new { message="商品已下架或庫存不足，請重新確認。" });
    }

    [HttpPut("{skuId:long}")]
    public async Task<IActionResult> SetQuantity(long skuId, QuantityInput input, CancellationToken ct)
    {
        if (MemberId is not Guid member) return Unauthorized();
        if (skuId <= 0 || input.Quantity is < 1 or > 100000) return BadRequest();
        await Connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand("update cmepms.member_cart_item set quantity=@quantity, updated_at=now() where member_id=@member and sku_id=@sku returning quantity", Connection);
        cmd.Parameters.AddWithValue("member", member); cmd.Parameters.AddWithValue("sku", skuId); cmd.Parameters.AddWithValue("quantity", input.Quantity);
        return await cmd.ExecuteScalarAsync(ct) is int quantity ? Ok(new { quantity }) : NotFound();
    }

    [HttpDelete("{skuId:long}")]
    public async Task<IActionResult> Remove(long skuId, CancellationToken ct)
    {
        if (MemberId is not Guid member) return Unauthorized();
        await Connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand("delete from cmepms.member_cart_item where member_id=@member and sku_id=@sku", Connection);
        cmd.Parameters.AddWithValue("member", member); cmd.Parameters.AddWithValue("sku", skuId);
        await cmd.ExecuteNonQueryAsync(ct);
        return NoContent();
    }
}
