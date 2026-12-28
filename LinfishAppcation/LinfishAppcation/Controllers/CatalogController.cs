using LinfishAppcation.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using LinfishAppcation.Services;
using System.Text.Json;

namespace LinfishAppcation.Controllers;

[ApiController, Route("api/catalog")]
public sealed class CatalogController(AppDbContext db, ProductImageService images) : ControllerBase
{
    [HttpGet("products")]
    public async Task<IActionResult> Products([FromQuery] string? group, [FromQuery] string? category, [FromQuery] string? q, [FromQuery] int? limit, [FromQuery] int offset, [FromQuery] long? productId, [FromQuery] bool featuredOnly, [FromQuery] bool saleOnly, [FromQuery] string? sort, CancellationToken ct)
    {
        Response.Headers.CacheControl = "private, no-store";
        if ((group?.Length ?? 0) > 32 || (category?.Length ?? 0) > 32 || (q?.Length ?? 0) > 120 ||
            limit is < 1 or > 101 || offset < 0 || offset > 1_000_000 || productId is <= 0 ||
            sort is not (null or "newest" or "price_asc" or "price_desc"))
            return BadRequest(new { message = "請檢查搜尋及分頁條件。" });

        var connection = (NpgsqlConnection)db.Database.GetDbConnection();

        await connection.OpenAsync(ct);

        // 2026-11-27：商品總數及規格可售組數直接依共用庫存計算。
        const string sql = """
            select p.id,p.product_no,p.product_name,p.description,c.pro_no,c.category_no,c.category_name,
                   s.id,s.sku_no,s.sku_name,case when @member then s.price else null end,coalesce(inv.stock_qty / nullif(s.units_per_sale,0),0)::integer,
                   (select object_key from cmepms.product_image i where i.product_id=p.id order by i.is_main desc,i.sort_order,i.id limit 1),
                   p.video_url,p.variation_name,case when @member then s.original_price else null end,s.image_key,
                   array(select i.object_key from cmepms.product_image i where i.product_id=p.id order by i.is_main desc,i.sort_order,i.id),
                   (select coalesce(sum(pi.stock_qty),0) from cmepms.product_inventory pi where pi.product_id=p.id and exists(select 1 from cmepms.product_sku ps where ps.inventory_id=pi.id and not ps.is_deleted)),s.inventory_id,s.units_per_sale,inv.attributes::text,p.inventory_unit,p.is_weekly_featured,p.is_sale_featured
              from cmepms.product p join cmepms.product_category c on c.id=p.category_id              left join cmepms.product_sku s on s.product_id=p.id and s.is_active and not s.is_deleted
              left join cmepms.product_inventory inv on inv.id=s.inventory_id
             where p.id in (
                select p2.id from cmepms.product p2 join cmepms.product_category c2 on c2.id=p2.category_id
                where p2.status='ACTIVE' and not p2.is_deleted and c2.is_active
                  and (@group is null or c2.pro_no=@group)
                  and (@category is null or c2.category_no=@category)
                  and (@q is null or position(lower(@q) in lower(p2.product_name || ' ' || coalesce(p2.description,''))) > 0)
                  and (@productId is null or p2.id=@productId)
                  and (not @featuredOnly or p2.is_weekly_featured)
                  and (not @saleOnly or p2.is_sale_featured)
                order by
                  case when @sort = 'price_asc' then (select min(s2.price) from cmepms.product_sku s2 where s2.product_id=p2.id and s2.is_active and not s2.is_deleted) end asc nulls last,
                  case when @sort = 'price_desc' then (select max(s2.price) from cmepms.product_sku s2 where s2.product_id=p2.id and s2.is_active and not s2.is_deleted) end desc nulls last,
                  p2.cre_date desc, p2.id desc limit @limit offset @offset
             ) order by
                  case when @sort = 'price_asc' then (select min(s2.price) from cmepms.product_sku s2 where s2.product_id=p.id and s2.is_active and not s2.is_deleted) end asc nulls last,
                  case when @sort = 'price_desc' then (select max(s2.price) from cmepms.product_sku s2 where s2.product_id=p.id and s2.is_active and not s2.is_deleted) end desc nulls last,
                  p.cre_date desc, p.id desc, s.id
            """;

        await using var cmd = new NpgsqlCommand(sql, connection); cmd.Parameters.AddWithValue("member", User.Identity?.IsAuthenticated == true);
        cmd.Parameters.Add("group", NpgsqlTypes.NpgsqlDbType.Text).Value = (object?)group ?? DBNull.Value;
        cmd.Parameters.Add("category", NpgsqlTypes.NpgsqlDbType.Text).Value = (object?)category ?? DBNull.Value;
        cmd.Parameters.Add("q", NpgsqlTypes.NpgsqlDbType.Text).Value = string.IsNullOrWhiteSpace(q) ? DBNull.Value : q.Trim();
        cmd.Parameters.Add("productId", NpgsqlTypes.NpgsqlDbType.Bigint).Value = (object?)productId ?? DBNull.Value;
        cmd.Parameters.AddWithValue("limit", limit ?? 25);
        cmd.Parameters.AddWithValue("offset", offset);
        cmd.Parameters.AddWithValue("featuredOnly", featuredOnly);
        cmd.Parameters.AddWithValue("saleOnly", saleOnly);
        cmd.Parameters.AddWithValue("sort", sort ?? "newest");

        await using var r = await cmd.ExecuteReaderAsync(ct);

        var products = new Dictionary<long, CatalogProduct>();

        while (await r.ReadAsync(ct))
        {
            var id = r.GetInt64(0);

            if (!products.TryGetValue(id, out var product))
            {

                product = new CatalogProduct(id, r.GetString(1), r.GetString(2), r.IsDBNull(3) ? "" : r.GetString(3), r.GetString(4), r.GetString(5), r.GetString(6), r.IsDBNull(12) ? null : images.ResolveUrl(r.GetString(12)), r.IsDBNull(13) ? null : r.GetString(13), r.IsDBNull(14) ? null : r.GetString(14), r.GetFieldValue<string[]>(17).Select(images.ResolveUrl).Where(x => x is not null).Select(x => x!).ToList(), r.GetInt64(18), r.GetString(22), r.GetBoolean(23), r.GetBoolean(24), []);

                products.Add(id, product);
            }

            if (!r.IsDBNull(7)) product.Skus.Add(new CatalogSku(r.GetInt64(7), r.GetString(8), r.GetString(9), r.IsDBNull(10) ? null : r.GetDecimal(10), r.GetInt32(11), r.IsDBNull(15) ? null : r.GetDecimal(15), r.IsDBNull(16) ? null : images.ResolveUrl(r.GetString(16)), r.GetInt32(20), JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(r.GetString(21)) ?? []));
        }

        return Ok(products.Values);
    }
    [HttpGet("products/count")]
    public async Task<IActionResult> ProductCount([FromQuery] string? group, [FromQuery] string? category, [FromQuery] string? q, [FromQuery] bool featuredOnly, [FromQuery] bool saleOnly, CancellationToken ct)
    {
        Response.Headers.CacheControl = "private, no-store";
        if ((group?.Length ?? 0) > 32 || (category?.Length ?? 0) > 32 || (q?.Length ?? 0) > 120)
            return BadRequest(new { message = "請檢查搜尋條件。" });
        var connection = (NpgsqlConnection)db.Database.GetDbConnection();
        await connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            select count(*) from cmepms.product p join cmepms.product_category c on c.id=p.category_id
            where p.status='ACTIVE' and not p.is_deleted and c.is_active
              and (@group is null or c.pro_no=@group)
              and (@category is null or c.category_no=@category)
              and (@q is null or position(lower(@q) in lower(p.product_name || ' ' || coalesce(p.description,''))) > 0)
              and (not @featuredOnly or p.is_weekly_featured)
              and (not @saleOnly or p.is_sale_featured)
            """, connection);
        cmd.Parameters.Add("group", NpgsqlTypes.NpgsqlDbType.Text).Value = (object?)group ?? DBNull.Value;
        cmd.Parameters.Add("category", NpgsqlTypes.NpgsqlDbType.Text).Value = (object?)category ?? DBNull.Value;
        cmd.Parameters.Add("q", NpgsqlTypes.NpgsqlDbType.Text).Value = string.IsNullOrWhiteSpace(q) ? DBNull.Value : q.Trim();
        cmd.Parameters.AddWithValue("featuredOnly", featuredOnly);
        cmd.Parameters.AddWithValue("saleOnly", saleOnly);
        return Ok(new { count = (long)(await cmd.ExecuteScalarAsync(ct))! });
    }
    [HttpGet("counts")]
    public async Task<IActionResult> Counts(CancellationToken ct)
    {
        Response.Headers.CacheControl = "private, no-store";
        var connection = (NpgsqlConnection)db.Database.GetDbConnection();
        await connection.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand("select c.pro_no,c.category_no,count(*) from cmepms.product p join cmepms.product_category c on c.id=p.category_id where p.status='ACTIVE' and not p.is_deleted and c.is_active group by c.pro_no,c.category_no", connection);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var counts = new List<object>();
        while (await reader.ReadAsync(ct)) counts.Add(new { group = reader.GetString(0), category = reader.GetString(1), count = reader.GetInt64(2) });
        return Ok(counts);
    }
    public sealed record CatalogProduct(long Id, string ProductNo, string ProductName, string Description, string ProNo, string CategoryNo, string CategoryName, string? Image, string? VideoUrl, string? VariationName, List<string> Images, long TotalStock, string InventoryUnit, bool IsWeeklyFeatured, bool IsSaleFeatured, List<CatalogSku> Skus);
    public sealed record CatalogSku(long Id, string SkuNo, string SkuName, decimal? Price, int StockQty, decimal? OriginalPrice, string? ImageKey, int UnitsPerSale, Dictionary<string, JsonElement> Attributes);
}
