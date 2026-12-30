using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using LinfishAppcation.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using LinfishAppcation.Services;

namespace LinfishAppcation.Controllers;

[ApiController, Route("api/orders"), Authorize]
public sealed class OrdersController(AppDbContext db, InventoryNotifications inventoryNotifications, IConfiguration config, ProductImageService imageService, VipMembershipService vipMembership) : ControllerBase
{
    private NpgsqlConnection Connection => (NpgsqlConnection)db.Database.GetDbConnection();
    public sealed record OrderInput(string? RecipientName, string? RecipientPhone, string? ShippingAddress, List<CheckoutItem>? Items, long? ShippingMethodId, decimal? ExpectedTotal, string? StoreName, string? StoreId, string? StoreAddress, string? CouponCode, string? StoreCategory);
    public sealed record QuoteInput(List<CheckoutItem>? Items, long? ShippingMethodId, string? CouponCode);
    public sealed record BulkDeleteInput(List<long>? OrderIds);

    [HttpPost("admin/bulk-delete"), Authorize(Roles = "admin"), EnableRateLimiting("session")]
    public async Task<IActionResult> BulkDelete(BulkDeleteInput input, CancellationToken ct)
    {
        if (input.OrderIds is not { Count: > 0 } || input.OrderIds.Any(id => id <= 0) || input.OrderIds.Distinct().Count() != input.OrderIds.Count)
            return BadRequest(new { message = "請選擇有效且不重複的訂單。" });

        var ids = input.OrderIds.Order().ToArray();
        await Connection.OpenAsync(ct);
        await using var tx = await Connection.BeginTransactionAsync(ct);
        try
        {
            await using (var locked = new NpgsqlCommand("select id from cmepms.orders where id=any(@ids) order by id for update", Connection, tx))
            {
                locked.Parameters.AddWithValue("ids", ids);
                var count = 0;
                await using var reader = await locked.ExecuteReaderAsync(ct);
                while (await reader.ReadAsync(ct)) count++;
                if (count != ids.Length) return Conflict(new { message = "部分訂單已不存在，沒有刪除任何訂單；請重新整理後再試。" });
            }

            const string sql = """
                delete from cmepms.after_sale_item where after_sale_id in (select id from cmepms.after_sale where order_id=any(@ids));
                delete from cmepms.after_sale where order_id=any(@ids);
                delete from cmepms.payment where order_id=any(@ids);
                delete from cmepms.shipment where order_id=any(@ids);
                delete from cmepms.coupon_redemption where order_id=any(@ids);
                delete from cmepms.monthly_coupon_usage where order_id=any(@ids);
                delete from cmepms.monthly_fixed_coupon_usage where order_id=any(@ids);
                delete from cmepms.order_notification_outbox where order_id=any(@ids);
                delete from cmepms.order_item where order_id=any(@ids);
                """;
            await using (var delete = new NpgsqlCommand(sql, Connection, tx))
            {
                delete.Parameters.AddWithValue("ids", ids);
                await delete.ExecuteNonQueryAsync(ct);
            }
            await using (var deleteOrders = new NpgsqlCommand("delete from cmepms.orders where id=any(@ids)", Connection, tx))
            {
                deleteOrders.Parameters.AddWithValue("ids", ids);
                if (await deleteOrders.ExecuteNonQueryAsync(ct) != ids.Length)
                    return Conflict(new { message = "部分訂單無法刪除，整批未刪除；請重新整理後再試。" });
            }
            await tx.CommitAsync(ct);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            return Conflict(new { message = "所選訂單有其他關聯資料，整批未刪除；請先確認資料庫關聯。" });
        }

        // 訂單刪除不變更實體庫存；會員消費統計由剩餘訂單重新計算。
        return Ok(new { deletedCount = ids.Length });
    }

    // 2026-11-27：刪除未付款訂單及其商品明細；保留付款、售後及核對中的訂單。
    [HttpDelete("{id:long}"), Authorize(Roles = "admin")]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await Connection.OpenAsync(ct);
        await using var tx = await Connection.BeginTransactionAsync(ct);
        await using (var check = new NpgsqlCommand("select coalesce(o.stat,''), exists(select 1 from cmepms.payment p where p.order_id=o.id), exists(select 1 from cmepms.after_sale a where a.order_id=o.id) from cmepms.orders o where o.id=@id for update of o", Connection, tx))
        {
            check.Parameters.AddWithValue("id", id);
            await using var reader = await check.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return NotFound();
            if (reader.GetString(0) is not ("" or "10" or "ZZ") || reader.GetBoolean(1) || reader.GetBoolean(2))
                return Conflict(new { message = "此訂單有付款、售後紀錄或正在核對中，無法刪除。" });
        }
        try
        {
            await using (var usage = new NpgsqlCommand("delete from cmepms.coupon_redemption where order_id=@id", Connection, tx)) { usage.Parameters.AddWithValue("id", id); await usage.ExecuteNonQueryAsync(ct); }
            await using (var usage = new NpgsqlCommand("delete from cmepms.monthly_coupon_usage where order_id=@id", Connection, tx)) { usage.Parameters.AddWithValue("id", id); await usage.ExecuteNonQueryAsync(ct); }
            await using (var usage = new NpgsqlCommand("delete from cmepms.monthly_fixed_coupon_usage where order_id=@id", Connection, tx)) { usage.Parameters.AddWithValue("id", id); await usage.ExecuteNonQueryAsync(ct); }
            await using (var items = new NpgsqlCommand("delete from cmepms.order_item where order_id=@id", Connection, tx)) { items.Parameters.AddWithValue("id", id); await items.ExecuteNonQueryAsync(ct); }
            await using (var order = new NpgsqlCommand("delete from cmepms.orders where id=@id", Connection, tx)) { order.Parameters.AddWithValue("id", id); await order.ExecuteNonQueryAsync(ct); }
            await tx.CommitAsync(ct);
            return NoContent();
        }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            return Conflict(new { message = "此訂單仍有其他關聯資料，無法刪除。" });
        }
    }

    [HttpPost("quote"), Authorize(Roles = "member"), EnableRateLimiting("session")]
    public async Task<IActionResult> Quote(QuoteInput input, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var memberId)) return Unauthorized();
        try { await Connection.OpenAsync(ct); var quote = await CheckoutCalculator.Calculate(Connection, null, input.Items, input.ShippingMethodId, false, ct, memberId, input.CouponCode); return Ok(quote); }
        catch (CheckoutException e) { return BadRequest(new { message = e.Message }); }
    }

    [HttpPost, Authorize(Roles = "member")]
    public async Task<IActionResult> Create(OrderInput input, CancellationToken ct)
    {
        var userIdText = User.FindFirstValue("sub");
        if (!Guid.TryParse(userIdText, out var userId)) return Unauthorized();
        var name = input.RecipientName?.Trim(); var phone = input.RecipientPhone?.Trim(); var address = input.ShippingAddress?.Trim();
        if (string.IsNullOrWhiteSpace(name) || name.Length > 100 || string.IsNullOrWhiteSpace(phone) || phone.Length > 30 || input.Items is null || input.Items.Any(x => !x.ExpectedUnitPrice.HasValue) || !input.ShippingMethodId.HasValue || !input.ExpectedTotal.HasValue)
            return BadRequest(new { message = "請檢查收件資料及商品數量。" });
        var member = await db.Members.AsNoTracking().SingleOrDefaultAsync(m => m.Id == userId, ct);
        if (member is null || string.IsNullOrWhiteSpace(member.UserNo) || member.UserNo.Length > 30 || string.IsNullOrWhiteSpace(member.UserEmail) || member.UserEmail.Length > 254) return BadRequest(new { message = "會員資料不完整，無法建立訂單。" });
        await Connection.OpenAsync(ct); await using var tx = await Connection.BeginTransactionAsync(ct);
        try
        {
            await using var customer = new NpgsqlCommand("""
                insert into cmepms.customer(customer_no,customer_name,email,phone)
                values(@no,@name,@email,@phone)
                on conflict(customer_no) do update set customer_name=excluded.customer_name,phone=excluded.phone,upd_date=now()
                where lower(cmepms.customer.email)=lower(excluded.email) and cmepms.customer.is_active
                returning id
                """, Connection, tx);
            customer.Parameters.AddWithValue("no", member.UserNo); customer.Parameters.AddWithValue("name", member.UserName); customer.Parameters.AddWithValue("email", member.UserEmail); customer.Parameters.Add("phone", NpgsqlTypes.NpgsqlDbType.Varchar).Value = (object?)member.UserPhone ?? DBNull.Value;
            var customerValue = await customer.ExecuteScalarAsync(ct); if (customerValue is null) return Conflict(new { message = "會員資料無法對應，請聯絡管理員。" });
            var quote = await CheckoutCalculator.Calculate(Connection, tx, input.Items, input.ShippingMethodId, true, ct, userId, input.CouponCode);
            // 物流設定目前依名稱辨識；門市資料合併存入收件地址。此流程不建立 ezShip 物流單。
            var options = System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant;
            var storeCategory = System.Text.RegularExpressions.Regex.IsMatch(quote.ShippingName, @"全家|family\s*mart", options) ? "TFM"
                : System.Text.RegularExpressions.Regex.IsMatch(quote.ShippingName, @"萊爾富|hi[ -]?life", options) ? "TLF" : null;
            if (storeCategory is not null)
            {
                var storeName = input.StoreName?.Trim(); var storeId = input.StoreId?.Trim(); var storeAddress = input.StoreAddress?.Trim();
                if (input.StoreCategory != storeCategory || string.IsNullOrWhiteSpace(storeName) || storeName.Length > 100 || string.IsNullOrWhiteSpace(storeId) || !System.Text.RegularExpressions.Regex.IsMatch(storeId, @"^[a-zA-Z0-9]{1,6}$") || storeId.Contains('\n') || storeId.Contains('\r') || string.IsNullOrWhiteSpace(storeAddress) || storeAddress.Length > 350 || storeName.Contains('\n') || storeName.Contains('\r') || storeAddress.Contains('\n') || storeAddress.Contains('\r'))
                    return BadRequest(new { message = "請選擇與配送方式相符的門市，並確認門市名稱、代碼及地址。" });
                var chain = storeCategory == "TFM" ? "全家" : "萊爾富";
                address = $"{(storeName.StartsWith(chain, StringComparison.Ordinal) ? storeName : chain + " " + storeName)}（門市代碼：{storeId}） {storeAddress}";
            }
            if (string.IsNullOrWhiteSpace(address) || address.Length > 500) return BadRequest(new { message = "請檢查收件地址。" });
            if (quote.Total != input.ExpectedTotal.Value) return Conflict(new { message = "稅額或運費已變更，請重新確認訂單金額。" });
            // 2026-11-27：訂單成立時只檢查現有庫存，不扣庫存；確認付款時才扣除。
            var year = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTimeOffset.UtcNow, "Asia/Taipei").Year;
            // Serialize number allocation for this year, including installations without an order_no unique index.
            await using (var allocationLock = new NpgsqlCommand("select pg_advisory_xact_lock(@key)", Connection, tx))
            {
                allocationLock.Parameters.AddWithValue("key", 0x4C460000L + year);
                await allocationLock.ExecuteNonQueryAsync(ct);
            }
            string no = ""; long orderId = 0;
            // 2026-11-27：新訂單的付款狀態設為 10（待付款）。
            await using var order = new NpgsqlCommand("insert into cmepms.orders(order_no,customer_id,stat,subtotal,shipping_fee,discount_amount,total_amount,recipient_name,recipient_phone,shipping_address,shipping_method_id,shipping_method_name,tax_amount,coupon_code) select @no,@customer,'10',@subtotal,@shipping,@discount,@total,@name,@phone,@address,@method,@method_name,@tax,@coupon where not exists(select 1 from cmepms.orders where order_no=@no) on conflict do nothing returning id", Connection, tx);
            var numberParameter = order.Parameters.Add("no", NpgsqlTypes.NpgsqlDbType.Varchar);
            order.Parameters.AddWithValue("customer", (long)customerValue); order.Parameters.AddWithValue("subtotal", quote.Subtotal); order.Parameters.AddWithValue("shipping", quote.ShippingFee); order.Parameters.AddWithValue("total", quote.Total); order.Parameters.AddWithValue("name", name); order.Parameters.AddWithValue("phone", phone); order.Parameters.AddWithValue("address", address); order.Parameters.AddWithValue("method", quote.SelectedShippingId); order.Parameters.AddWithValue("method_name", quote.ShippingName); order.Parameters.AddWithValue("tax", quote.TaxAmount);
            order.Parameters.AddWithValue("discount", quote.DiscountAmount); order.Parameters.Add("coupon", NpgsqlTypes.NpgsqlDbType.Varchar).Value=(object?)quote.CouponCode ?? DBNull.Value;
            for (var attempt = 0; attempt < 100; attempt++)
            {
                no = $"LF{year}{RandomNumberGenerator.GetInt32(10_000_000):D7}";
                numberParameter.Value = no;
                var inserted = await order.ExecuteScalarAsync(ct);
                if (inserted is long id) { orderId = id; break; }
            }
            if (orderId == 0) return Conflict(new { message = "無法產生不重複的訂單編號，請稍後再試。" });
            if (quote.CouponCode is not null)
            {
                if (quote.CouponCampaignId is null || quote.CouponKind is not ("percent" or "fixed")) throw new InvalidOperationException("Missing coupon campaign.");
                await using var usage = new NpgsqlCommand("insert into cmepms.coupon_redemption(coupon_kind,campaign_id,member_id,order_id,code) values(@kind,@campaign,@member,@order,@code)",Connection,tx);
                usage.Parameters.AddWithValue("kind",quote.CouponKind); usage.Parameters.AddWithValue("campaign",quote.CouponCampaignId.Value); usage.Parameters.AddWithValue("member",userId); usage.Parameters.AddWithValue("order",orderId); usage.Parameters.AddWithValue("code",quote.CouponCode);
                await usage.ExecuteNonQueryAsync(ct);
            }
            foreach (var line in quote.Lines)
            {
                await using var cmd = new NpgsqlCommand("insert into cmepms.order_item(order_id,sku_id,inventory_id,units_per_sale,product_name,sku_name,sku_no,unit_price,quantity,line_amount,tax_name,tax_rate_percent,price_includes_tax,tax_amount,image_key) values(@order,@sku,@inventory,@units,@product,@name,@no,@price,@qty,@amount,@tax_name,@rate,@included,@tax,(select coalesce(s.image_key,(select object_key from cmepms.product_image where product_id=s.product_id order by is_main desc,sort_order,id limit 1)) from cmepms.product_sku s where s.id=@sku))", Connection, tx);
                cmd.Parameters.AddWithValue("inventory", line.InventoryId);
                cmd.Parameters.AddWithValue("units", line.UnitsPerSale);
                cmd.Parameters.AddWithValue("order", orderId); cmd.Parameters.AddWithValue("sku", line.SkuId); cmd.Parameters.AddWithValue("product", line.ProductName); cmd.Parameters.AddWithValue("name", line.SkuName); cmd.Parameters.AddWithValue("no", line.SkuNo); cmd.Parameters.AddWithValue("price", line.UnitPrice); cmd.Parameters.AddWithValue("qty", line.Quantity); cmd.Parameters.AddWithValue("amount", line.UnitPrice * line.Quantity + line.AdditionalTax); cmd.Parameters.AddWithValue("tax_name", line.TaxName); cmd.Parameters.AddWithValue("rate", line.TaxRate); cmd.Parameters.AddWithValue("included", line.IncludesTax); cmd.Parameters.AddWithValue("tax", line.TaxAmount); await cmd.ExecuteNonQueryAsync(ct);
            }
            // 只移除本次結帳的規格；下單與清除購物車必須在同一交易中完成。
            await using (var clearCart = new NpgsqlCommand("delete from cmepms.member_cart_item c using cmepms.order_item i where c.member_id=@member and i.order_id=@order and c.sku_id=i.sku_id and c.quantity=i.quantity", Connection, tx))
            {
                clearCart.Parameters.AddWithValue("member", userId);
                clearCart.Parameters.AddWithValue("order", orderId);
                await clearCart.ExecuteNonQueryAsync(ct);
            }
            await tx.CommitAsync(ct); return Ok(new { id = orderId, orderNo = no, total = quote.Total });
        }
        catch (CheckoutException ex)
        {
            return Conflict(new { message = ex.Message });
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation) { return Conflict(new { message = "會員或訂單資料衝突，請聯絡管理員。" }); }
    }

    [HttpGet]
    public async Task<IActionResult> Mine(CancellationToken ct) => await ListOrders(false, ct);
    [HttpGet("admin"), Authorize(Roles = "admin")]
    public async Task<IActionResult> Admin(CancellationToken ct) => await ListOrders(true, ct);
    [HttpGet("admin/stats"), Authorize(Roles = "admin")]
    public async Task<IActionResult> AdminStats(CancellationToken ct)
    {
        // 2026-11-27：訂單統計以 stat 為準，出貨狀態待後續物流流程定義。
        await Connection.OpenAsync(ct); await using var cmd = new NpgsqlCommand("""
            select count(*),count(*) filter(where stat='10'),count(*) filter(where stat='ZZ'),count(*) filter(where stat in ('DD','30','40')),
                   coalesce(sum(total_amount),0),coalesce(sum(total_amount) filter(where stat in ('DD','30','40')),0),coalesce(sum(total_amount) filter(where stat='ZZ'),0),
                   (select coalesce(sum(refund_amount),0) from cmepms.after_sale where refunded_at is not null), count(*) filter(where stat='20')
              from cmepms.orders
            """, Connection); await using var r = await cmd.ExecuteReaderAsync(ct); await r.ReadAsync(ct);
        return Ok(new { totalOrders = r.GetInt64(0), pendingPayment = r.GetInt64(1), cancelled = r.GetInt64(2), paidOrders = r.GetInt64(3), totalAmount = r.GetDecimal(4), paidAmount = r.GetDecimal(5), cancelledAmount = r.GetDecimal(6), refundedAmount = r.GetDecimal(7), pendingVerification = r.GetInt64(8) });
    }
    private async Task<IActionResult> ListOrders(bool admin, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var userId)) return Unauthorized();
        var member = await db.Members.AsNoTracking().SingleOrDefaultAsync(m => m.Id == userId, ct);
        if (member is null || string.IsNullOrWhiteSpace(member.UserEmail)) return Unauthorized();
        await Connection.OpenAsync(ct);
        // 2026-11-27：訂單列表回傳 stat，讓會員與管理員同步查看付款及取消狀態。
        await using var cmd = new NpgsqlCommand("select o.id,o.order_no,o.stat,o.total_amount,o.ordered_at,c.customer_no,c.customer_name,exists(select 1 from cmepms.payment p where p.order_id=o.id and p.payment_status='PAID') from cmepms.orders o join cmepms.customer c on c.id=o.customer_id where @admin or (c.customer_no=@member and lower(c.email)=lower(@email)) order by o.id desc", Connection);
        cmd.Parameters.AddWithValue("admin", admin); cmd.Parameters.AddWithValue("member", member.UserNo); cmd.Parameters.AddWithValue("email", member.UserEmail);
        await using var r = await cmd.ExecuteReaderAsync(ct); var list = new List<object>();
        while (await r.ReadAsync(ct)) list.Add(new { id = r.GetInt64(0), orderNo = r.GetString(1), total = r.GetDecimal(3), orderedAt = r.GetDateTime(4), customerNo = r.GetString(5), customerName = r.GetString(6), isPaid = r.GetBoolean(7), stat = r.IsDBNull(2) ? null : r.GetString(2) });
        return Ok(list);
    }

    // 2026-11-27：訂單明細包含顧客回報的轉帳資料，供本人及管理員核對。
    [HttpGet("{id:long}")]
    public async Task<IActionResult> Detail(long id, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var userId)) return Unauthorized();
        var member = await db.Members.AsNoTracking().SingleOrDefaultAsync(m => m.Id == userId, ct);
        if (member is null || string.IsNullOrWhiteSpace(member.UserEmail)) return Unauthorized();
        await Connection.OpenAsync(ct); var admin = User.IsInRole("admin");
        await using var cmd = new NpgsqlCommand("select o.order_no,o.stat,o.subtotal,o.shipping_fee,o.discount_amount,o.total_amount,o.recipient_name,o.recipient_phone,o.shipping_address,o.ordered_at,c.customer_no,c.customer_name,exists(select 1 from cmepms.payment p where p.order_id=o.id and p.payment_status='PAID'),o.tax_amount,o.shipping_method_name,o.transfer_last_four,o.transfer_reported_at,o.tracking_number,o.shipped_at,o.coupon_code from cmepms.orders o join cmepms.customer c on c.id=o.customer_id where o.id=@id and (@admin or (c.customer_no=@member and lower(c.email)=lower(@email)))", Connection);
        cmd.Parameters.AddWithValue("id", id); cmd.Parameters.AddWithValue("admin", admin); cmd.Parameters.AddWithValue("member", member.UserNo); cmd.Parameters.AddWithValue("email", member.UserEmail);
        object header;
        await using (var r = await cmd.ExecuteReaderAsync(ct)) { if (!await r.ReadAsync(ct)) return NotFound(); header = new { id, orderNo = r.GetString(0), subtotal = r.GetDecimal(2), shipping = r.GetDecimal(3), discount = r.GetDecimal(4), total = r.GetDecimal(5), recipientName = r.GetString(6), recipientPhone = r.GetString(7), shippingAddress = r.GetString(8), orderedAt = r.GetDateTime(9), customerNo = r.GetString(10), customerName = r.GetString(11), isPaid = r.GetBoolean(12), taxAmount = r.GetDecimal(13), shippingMethodName = r.IsDBNull(14) ? null : r.GetString(14), transferLastFour = r.IsDBNull(15) ? null : r.GetString(15), transferReportedAt = r.IsDBNull(16) ? (DateTime?)null : r.GetDateTime(16), trackingNumber = r.IsDBNull(17) ? null : r.GetString(17), shippedAt = r.IsDBNull(18) ? (DateTime?)null : r.GetDateTime(18), couponCode = r.IsDBNull(19) ? null : r.GetString(19), stat = r.IsDBNull(1) ? null : r.GetString(1) }; }
        await using var lines = new NpgsqlCommand("select i.id,i.product_name,i.sku_name,i.sku_no,i.unit_price,i.quantity,i.line_amount,i.tax_name,i.tax_rate_percent,i.price_includes_tax,i.tax_amount,i.units_per_sale,coalesce(i.image_key,s.image_key,(select object_key from cmepms.product_image where product_id=s.product_id order by is_main desc,sort_order,id limit 1)) from cmepms.order_item i left join cmepms.product_sku s on s.id=i.sku_id where i.order_id=@id order by i.id", Connection); lines.Parameters.AddWithValue("id", id);
        await using var reader = await lines.ExecuteReaderAsync(ct); var items = new List<object>(); while (await reader.ReadAsync(ct)) items.Add(new { id = reader.GetInt64(0), productName = reader.GetString(1), skuName = reader.GetString(2), skuNo = reader.GetString(3), unitPrice = reader.GetDecimal(4), quantity = reader.GetInt32(5), amount = reader.GetDecimal(6), taxName = reader.IsDBNull(7) ? null : reader.GetString(7), taxRate = reader.IsDBNull(8) ? (decimal?)null : reader.GetDecimal(8), priceIncludesTax = reader.IsDBNull(9) ? (bool?)null : reader.GetBoolean(9), taxAmount = reader.IsDBNull(10) ? (decimal?)null : reader.GetDecimal(10), unitsPerSale = reader.GetInt32(11), imageUrl = reader.IsDBNull(12) ? null : imageService.ResolveUrl(reader.GetString(12)) });
        return Ok(new { order = header, items });
    }

    // 2026-11-27：會員回報轉出帳號後四碼；實際收款仍由管理員確認。
    public sealed record TransferInput(string? LastFour);
    [HttpPost("{id:long}/transfer-report"), Authorize(Roles = "member")]
    public async Task<IActionResult> ReportTransfer(long id, TransferInput input, CancellationToken ct)
    {
        var lastFour = input.LastFour?.Trim();
        if (lastFour is null || lastFour.Length != 4 || lastFour.Any(c => c < '0' || c > '9'))
            return BadRequest(new { message = "請輸入轉帳帳號後四碼，限四位數字。" });
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var userId)) return Unauthorized();
        var member = await db.Members.AsNoTracking().SingleOrDefaultAsync(m => m.Id == userId, ct);
        if (member is null || string.IsNullOrWhiteSpace(member.UserEmail)) return Unauthorized();
        await Connection.OpenAsync(ct);
        await using var tx = await Connection.BeginTransactionAsync(ct);
        await using var locked = new NpgsqlCommand("select o.stat,exists(select 1 from cmepms.payment p where p.order_id=o.id and p.payment_status='PAID') from cmepms.orders o join cmepms.customer c on c.id=o.customer_id where o.id=@id and c.customer_no=@no and lower(c.email)=lower(@email) for update of o", Connection, tx);
        locked.Parameters.AddWithValue("id", id); locked.Parameters.AddWithValue("no", member.UserNo); locked.Parameters.AddWithValue("email", member.UserEmail);
        string status; bool paid;
        await using (var reader = await locked.ExecuteReaderAsync(ct))
        {
            if (!await reader.ReadAsync(ct)) return NotFound();
            status = reader.IsDBNull(0) ? "" : reader.GetString(0); paid = reader.GetBoolean(1);
        }
        // 2026-11-27：提交或更正轉帳資料後，訂單進入 20 核對中。
        if (paid || status is not ("10" or "20")) return Conflict(new { message = "此訂單目前無法提交轉帳資料。" });
        await using var update = new NpgsqlCommand("update cmepms.orders set transfer_last_four=@last,transfer_reported_at=now(),stat='20',upd_date=now() where id=@id", Connection, tx);
        update.Parameters.AddWithValue("last", lastFour); update.Parameters.AddWithValue("id", id);
        await update.ExecuteNonQueryAsync(ct);

        var adminEmail = config["OrderNotifications:AdminEmail"] ?? config["PasswordReset:SenderEmail"];
        if (string.IsNullOrWhiteSpace(adminEmail)) return StatusCode(503, new { message = "訂單通知尚未完成設定，請聯絡客服。" });
        string orderNo, recipientName, recipientPhone, address, shippingName;
        decimal subtotal, shipping, discount, tax, total;
        await using (var summary = new NpgsqlCommand("select order_no,recipient_name,recipient_phone,shipping_address,coalesce(shipping_method_name,''),subtotal,shipping_fee,discount_amount,tax_amount,total_amount from cmepms.orders where id=@id", Connection, tx))
        {
            summary.Parameters.AddWithValue("id", id);
            await using var reader = await summary.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return NotFound();
            orderNo=reader.GetString(0); recipientName=reader.GetString(1); recipientPhone=reader.GetString(2); address=reader.GetString(3); shippingName=reader.GetString(4);
            subtotal=reader.GetDecimal(5); shipping=reader.GetDecimal(6); discount=reader.GetDecimal(7); tax=reader.GetDecimal(8); total=reader.GetDecimal(9);
        }
        var body = new StringBuilder();
        body.AppendLine("已收到轉帳資料，訂單等待管理員核對入帳；目前尚未確認收款。")
            .AppendLine().AppendLine($"訂單編號：{orderNo}").AppendLine($"訂購人：{member.UserName}")
            .AppendLine($"收件人：{recipientName}").AppendLine($"聯絡電話：{recipientPhone}").AppendLine($"收件地址：{address}")
            .AppendLine($"轉出帳號後四碼：{lastFour}").AppendLine().AppendLine("商品明細：");
        await using (var lines = new NpgsqlCommand("select product_name,sku_name,unit_price,quantity,line_amount from cmepms.order_item where order_id=@id order by id", Connection, tx))
        {
            lines.Parameters.AddWithValue("id", id);
            await using var reader = await lines.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct)) body.AppendLine($"・{reader.GetString(0)} / {reader.GetString(1)}，單價 NT${reader.GetDecimal(2):0.##} × {reader.GetInt32(3)}，小計 NT${reader.GetDecimal(4):0.##}");
        }
        body.AppendLine().AppendLine($"商品小計：NT${subtotal:0.##}").AppendLine($"稅額合計：NT${tax:0.##}")
            .AppendLine($"配送方式：{shippingName}").AppendLine($"運費：NT${shipping:0.##}")
            .AppendLine($"折扣：NT${discount:0.##}").AppendLine($"訂單總額：NT${total:0.##}")
            .AppendLine().AppendLine("魚軒水族館");
        foreach (var email in new[] { member.UserEmail, adminEmail }.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            await using var enqueue = new NpgsqlCommand("insert into cmepms.order_notification_outbox(order_id,recipient_email,subject,body) values(@id,@email,@subject,@body)", Connection, tx);
            enqueue.Parameters.AddWithValue("id", id); enqueue.Parameters.AddWithValue("email", email);
            enqueue.Parameters.AddWithValue("subject", $"魚軒水族館訂單 {orderNo} 轉帳資料已提交"); enqueue.Parameters.AddWithValue("body", body.ToString());
            await enqueue.ExecuteNonQueryAsync(ct);
        }
        await tx.CommitAsync(ct); return NoContent();
    }

    public sealed record StatusInput(string? Status);
    [HttpPost("{id:long}/cancel")]
    public async Task<IActionResult> Cancel(long id, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var userId)) return Unauthorized();
        var member = await db.Members.AsNoTracking().SingleOrDefaultAsync(m => m.Id == userId, ct);
        if (member is null || string.IsNullOrWhiteSpace(member.UserEmail)) return Unauthorized();
        await Connection.OpenAsync(ct); await using var tx = await Connection.BeginTransactionAsync(ct);
        await using var order = new NpgsqlCommand("select coalesce(o.stat,'') from cmepms.orders o join cmepms.customer c on c.id=o.customer_id where o.id=@id and (@admin or (c.customer_no=@no and lower(c.email)=lower(@email))) for update of o", Connection, tx);
        order.Parameters.AddWithValue("id", id); order.Parameters.AddWithValue("admin", User.IsInRole("admin")); order.Parameters.AddWithValue("no", member.UserNo); order.Parameters.AddWithValue("email", member.UserEmail);
        var status = await order.ExecuteScalarAsync(ct) as string; if (status is null) return NotFound();
        if (status != "10") return Conflict(new { message = "此訂單狀態無法取消。" });
        // 2026-11-27：禁止會員及管理員透過一般取消流程取消已付款訂單。
        await using var paid = new NpgsqlCommand("select coalesce(stat='DD',false) or exists(select 1 from cmepms.payment where order_id=@id and payment_status='PAID') from cmepms.orders where id=@id", Connection, tx); paid.Parameters.AddWithValue("id", id);
        if ((bool)(await paid.ExecuteScalarAsync(ct))!) return Conflict(new { message = "訂單已付款，不能取消；如有問題請透過售後處理。" });
        // 2026-11-27：提交轉帳資料後由管理員核對，避免顧客自行取消已轉帳的訂單。
        if (!User.IsInRole("admin"))
        {
            await using var reported = new NpgsqlCommand("select transfer_reported_at is not null from cmepms.orders where id=@id", Connection, tx);
            reported.Parameters.AddWithValue("id", id);
            if ((bool)(await reported.ExecuteScalarAsync(ct))!) return Conflict(new { message = "已提交轉帳資料，如需取消請聯絡管理員核對退款。" });
        }
        // 2026-11-27：未付款訂單尚未扣庫存，取消時不回補。
        // 2026-11-27：取消訂單時同步標記 ZZ，並保留原付款紀錄。
        await using var update = new NpgsqlCommand("update cmepms.orders set stat='ZZ',upd_date=now() where id=@id", Connection, tx); update.Parameters.AddWithValue("id", id); await update.ExecuteNonQueryAsync(ct);
        await using var usage = new NpgsqlCommand("delete from cmepms.monthly_coupon_usage where order_id=@id", Connection, tx); usage.Parameters.AddWithValue("id", id); await usage.ExecuteNonQueryAsync(ct);
        await using var redemption = new NpgsqlCommand("delete from cmepms.coupon_redemption where order_id=@id", Connection, tx); redemption.Parameters.AddWithValue("id", id); await redemption.ExecuteNonQueryAsync(ct);
        await using var fixedUsage = new NpgsqlCommand("delete from cmepms.monthly_fixed_coupon_usage where order_id=@id", Connection, tx); fixedUsage.Parameters.AddWithValue("id", id); await fixedUsage.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct); return NoContent();
    }

    // 2026-11-27：管理員核對未通過時退回待付款，保留原轉帳資料供追查。
    [HttpPost("{id:long}/reject-transfer"), Authorize(Roles = "admin")]
    public async Task<IActionResult> RejectTransfer(long id, CancellationToken ct)
    {
        await Connection.OpenAsync(ct);
        await using var tx = await Connection.BeginTransactionAsync(ct);
        await using var cmd = new NpgsqlCommand("update cmepms.orders set stat='10',upd_date=now() where id=@id and stat='20' and not exists(select 1 from cmepms.payment p where p.order_id=@id and p.payment_status='PAID') returning id", Connection, tx);
        cmd.Parameters.AddWithValue("id", id);
        if (await cmd.ExecuteScalarAsync(ct) is null) return Conflict(new { message = "訂單狀態已變更，無法退回待付款。" });
        await tx.CommitAsync(ct); return NoContent();
    }

    [HttpPost("{id:long}/confirm-payment"), Authorize(Roles = "admin")]
    public async Task<IActionResult> ConfirmPayment(long id, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var adminId)) return Unauthorized();
        await Connection.OpenAsync(ct); await using var tx = await Connection.BeginTransactionAsync(ct);
        await using var locked = new NpgsqlCommand("select coalesce(stat,''),total_amount from cmepms.orders where id=@id for update", Connection, tx);
        locked.Parameters.AddWithValue("id", id); string status; decimal total;
        await using (var r = await locked.ExecuteReaderAsync(ct)) { if (!await r.ReadAsync(ct)) return NotFound(); status = r.GetString(0); total = r.GetDecimal(1); }
        // 2026-11-27：核對中訂單可人工確認收款；保留原有待付款人工確認流程。
        if (status is not ("10" or "20")) return Conflict(new { message = "只有待付款或核對中訂單才能確認付款。" });
        await using var paid = new NpgsqlCommand("select exists(select 1 from cmepms.payment where order_id=@id and payment_status='PAID')", Connection, tx); paid.Parameters.AddWithValue("id", id);
        if ((bool)(await paid.ExecuteScalarAsync(ct))!) return Conflict(new { message = "訂單已確認付款。" });
        // 2026-11-27：確認付款時依訂單快照彙總實際庫存數量，與付款及狀態變更同一交易。
        var quantities = new List<(long InventoryId, long Quantity)>();
        await using (var items = new NpgsqlCommand("select inventory_id, sum(quantity::bigint * units_per_sale::bigint)::bigint, bool_or(quantity is null or units_per_sale is null or quantity <= 0 or units_per_sale <= 0) from cmepms.order_item where order_id=@id group by inventory_id order by inventory_id", Connection, tx))
        {
            items.Parameters.AddWithValue("id", id);
            await using var reader = await items.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                if (reader.IsDBNull(0) || reader.IsDBNull(1) || reader.GetBoolean(2)) return Conflict(new { message = "訂單庫存資料不完整，請聯絡管理員處理。" });
                quantities.Add((reader.GetInt64(0), reader.GetInt64(1)));
            }
        }
        if (quantities.Count == 0) return Conflict(new { message = "訂單沒有商品明細，無法確認付款。" });
        foreach (var item in quantities)
        {
            if (item.Quantity <= 0 || item.Quantity > int.MaxValue) return Conflict(new { message = "訂單商品數量不正確，無法確認付款。" });
            await using var stock = new NpgsqlCommand("update cmepms.product_inventory set stock_qty=stock_qty-@qty,upd_date=now() where id=@id and stock_qty>=@qty", Connection, tx);
            stock.Parameters.AddWithValue("id", item.InventoryId); stock.Parameters.AddWithValue("qty", (int)item.Quantity);
            if (await stock.ExecuteNonQueryAsync(ct) != 1) return Conflict(new { message = "商品庫存不足或庫存資料不存在，尚未確認付款及扣庫存；請先核對並人工處理已收到的款項。" });
        }
        await using var insert = new NpgsqlCommand("insert into cmepms.payment(order_id,payment_no,payment_method,payment_status,amount,paid_at,confirmed_by) values(@id,@no,'MANUAL','PAID',@amount,now(),@admin)", Connection, tx);
        insert.Parameters.AddWithValue("id", id); insert.Parameters.AddWithValue("no", "PM" + Guid.NewGuid().ToString("N").ToUpperInvariant()); insert.Parameters.AddWithValue("amount", total); insert.Parameters.AddWithValue("admin", adminId);
        // 2026-11-27：付款紀錄與訂單 stat=DD 在同一交易中儲存。
        await insert.ExecuteNonQueryAsync(ct);
        await using var updateStat = new NpgsqlCommand("update cmepms.orders set stat='DD',upd_date=now() where id=@id", Connection, tx);
        updateStat.Parameters.AddWithValue("id", id); await updateStat.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);
        // 2026-11-27：交易確實完成後才通知所有前後台更新庫存。
        inventoryNotifications.Publish();
        await vipMembership.TryRefreshAsync(CancellationToken.None);
        return NoContent();
    }
    // 2026-11-27：管理員填寫黑貓託運單號並確認出貨；更正單號保留第一次出貨時間。
    public sealed record ShippingInput(string? TrackingNumber, string? Carrier);
    [HttpPost("{id:long}/shipment"), Authorize(Roles = "admin")]
    public async Task<IActionResult> RecordShipment(long id, ShippingInput input, CancellationToken ct)
    {
        var raw = input.TrackingNumber?.Trim() ?? "";
        if (raw.Any(c => (c < '0' || c > '9') && c != '-' && c != ' ')) return BadRequest(new { message = "託運單號只能包含數字、空格或連字號。" });
        var number = raw.Replace("-", "").Replace(" ", "");
        var carrier = input.Carrier ?? "blackcat";
        if (carrier is not ("blackcat" or "ezship")) return BadRequest(new { message = "不支援此物流類型。" });
        if (carrier == "ezship")
        {
            if (raw != number || number.Length is not (8 or 9) || number.All(c => c == '0')) return BadRequest(new { message = "請輸入有效的 8 碼或 9 碼 ezShip 店到店編號。" });
        }
        else if (number.Length is not (10 or 12)) return BadRequest(new { message = "請輸入 10 碼或 12 碼託運單號。" });
        await Connection.OpenAsync(ct);
        await using var tx = await Connection.BeginTransactionAsync(ct);
        await using var cmd = new NpgsqlCommand("update cmepms.orders set tracking_number=@number, shipped_at=coalesce(shipped_at,now()), stat='30', upd_date=now() where id=@id and stat in ('DD','30') and exists(select 1 from cmepms.payment p where p.order_id=@id and p.payment_status='PAID') and ((coalesce(shipping_method_name,'') ~* '(全家|family[[:space:]]*mart|萊爾富|hi[ -]?life)') = (@carrier = 'ezship')) returning id", Connection, tx);
        cmd.Parameters.AddWithValue("number", number); cmd.Parameters.AddWithValue("id", id); cmd.Parameters.AddWithValue("carrier", carrier);
        if (await cmd.ExecuteScalarAsync(ct) is null) return Conflict(new { message = "只有已確認付款或已出貨的訂單可管理單號，請確認物流類型與訂單配送方式相符。" });
        await tx.CommitAsync(ct); return NoContent();
    }

    /// <summary>
    /// 2026-11-27：會員本人或管理員確認送達後，已出貨訂單轉為 40 已完成。
    /// </summary>
    /// <param name="id"></param>
    /// <param name="ct"></param>
    /// <returns></returns>
    [HttpPost("{id:long}/complete")]
    public async Task<IActionResult> Complete(long id, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("sub"), out var userId))
        {
            return Unauthorized();
        }

        var member = await db.Members.AsNoTracking().SingleOrDefaultAsync(m => m.Id == userId, ct);

        if (member is null || string.IsNullOrWhiteSpace(member.UserEmail))
        {
            return Unauthorized();
        }

        await Connection.OpenAsync(ct);

        await using var tx = await Connection.BeginTransactionAsync(ct);

        const string updateSQL = @"
                                    UPDATE cmepms.orders o
                                    SET stat = '40',
                                        upd_date = now()
                                    FROM cmepms.customer c
                                    WHERE o.id = @id
                                      AND o.customer_id = c.id
                                      AND ( @admin OR ( c.customer_no = @no AND lower(c.email) = lower(@email) ) )
                                      AND o.stat = '30'
                                      AND o.tracking_number IS NOT NULL
                                      AND o.shipped_at IS NOT NULL
                                      AND EXISTS ( SELECT 1 FROM cmepms.payment p WHERE p.order_id = o.id AND p.payment_status = 'PAID' )
                                    RETURNING o.id";

        await using var cmd = new NpgsqlCommand(updateSQL, Connection, tx);

        cmd.Parameters.AddWithValue("id", id);
        cmd.Parameters.AddWithValue("admin", User.IsInRole("admin"));
        cmd.Parameters.AddWithValue("no", member.UserNo);
        cmd.Parameters.AddWithValue("email", member.UserEmail);

        if (await cmd.ExecuteScalarAsync(ct) is null)
        {
            return Conflict(new { message = "訂單不存在、無權操作或狀態已變更；請重新整理後確認。" });
        }

        await tx.CommitAsync(ct);

        return NoContent();
    }
}
