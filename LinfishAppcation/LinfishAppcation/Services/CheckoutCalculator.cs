using Npgsql;
using System.Data.Common;

namespace LinfishAppcation.Services;

public sealed record CheckoutItem(long SkuId,int Quantity,decimal? ExpectedUnitPrice);
public sealed record CheckoutLine(long SkuId,long InventoryId,int UnitsPerSale,string ProductName,string SkuName,string SkuNo,int Quantity,decimal UnitPrice,long TaxId,string TaxName,decimal TaxRate,bool IncludesTax,bool AllowMixed,decimal TaxAmount,decimal AdditionalTax,string Zone,long[] ShippingIds);
public sealed record DeliveryOption(long Id,string Name,string Zone,decimal Fee,decimal? FreeThreshold);
public sealed record CheckoutQuote(List<CheckoutLine> Lines,List<DeliveryOption> Options,long SelectedShippingId,string ShippingName,decimal Subtotal,decimal TaxAmount,decimal AdditionalTax,decimal ShippingFee,decimal Total,decimal DiscountAmount,string? CouponCode,string? CouponKind,[property: System.Text.Json.Serialization.JsonIgnore] Guid? CouponCampaignId);
public sealed class CheckoutException(string message):Exception(message);

public static class CheckoutCalculator
{
 public static (decimal Discount,decimal Tax) CalculateDiscountedLine(decimal amount,decimal payPercent,decimal rate,bool includesTax)
 {
  var discount=decimal.Round(amount*(100m-payPercent)/100m,2,MidpointRounding.AwayFromZero);
  var discounted=amount-discount;
  var tax=decimal.Round(includesTax ? discounted*rate/(100m+rate) : discounted*rate/100m,0,MidpointRounding.AwayFromZero);
  return (discount,tax);
 }
 // 依商品金額比例分攤固定折扣，餘數依穩定順序處理。
 public static decimal[] AllocateFixedDiscount(IReadOnlyList<decimal> amounts,decimal fixedAmount)
 {
  var discounts=new decimal[amounts.Count];var subtotal=amounts.Sum();
  if(subtotal<=0 || fixedAmount<=0)return discounts;
  var target=decimal.Round(Math.Min(fixedAmount,subtotal),2,MidpointRounding.AwayFromZero);
  var remainders=new List<(int Index,decimal Remainder)>();
  for(var i=0;i<amounts.Count;i++){
   var exact=target*amounts[i]/subtotal; discounts[i]=decimal.Floor(exact*100m)/100m;
   remainders.Add((i,exact-discounts[i]));
  }
  var cents=(int)((target-discounts.Sum())*100m);
  foreach(var item in remainders.OrderByDescending(x=>x.Remainder).ThenBy(x=>x.Index).Take(cents))discounts[item.Index]+=0.01m;
  return discounts;
 }
 public static async Task<CheckoutQuote> Calculate(NpgsqlConnection connection,NpgsqlTransaction? tx,IReadOnlyList<CheckoutItem>? items,long? shippingId,bool lockRows,CancellationToken ct,Guid? memberId=null,string? couponCode=null)
 {
  if(items is null || items.Count is <1 or >100 || items.Any(x=>x.SkuId<=0 || x.Quantity is <1 or >10000) || items.Select(x=>x.SkuId).Distinct().Count()!=items.Count)throw new CheckoutException("請檢查商品與購買數量。");
  if(lockRows){
   var productIds=new List<long>();await using(var map=new NpgsqlCommand("select distinct product_id from cmepms.product_sku where id=any(@ids) order by product_id",connection,tx)){map.Parameters.AddWithValue("ids",items.Select(x=>x.SkuId).ToArray());await using var reader=await map.ExecuteReaderAsync(ct);while(await reader.ReadAsync(ct))productIds.Add(reader.GetInt64(0));}
   foreach(var productId in productIds){await using var product=new NpgsqlCommand("select id from cmepms.product where id=@id for share",connection,tx);product.Parameters.AddWithValue("id",productId);await product.ExecuteScalarAsync(ct);}
   var inventoryIds=new List<long>();await using(var map=new NpgsqlCommand("select distinct inventory_id from cmepms.product_sku where id=any(@ids) order by inventory_id",connection,tx)){map.Parameters.AddWithValue("ids",items.Select(x=>x.SkuId).ToArray());await using var reader=await map.ExecuteReaderAsync(ct);while(await reader.ReadAsync(ct))inventoryIds.Add(reader.GetInt64(0));}
   foreach(var inventoryId in inventoryIds){await using var stock=new NpgsqlCommand("select id from cmepms.product_inventory where id=@id for update",connection,tx);stock.Parameters.AddWithValue("id",inventoryId);await stock.ExecuteScalarAsync(ct);}
   foreach(var item in items.OrderBy(x=>x.SkuId)){await using var sku=new NpgsqlCommand("select id from cmepms.product_sku where id=@id for update",connection,tx);sku.Parameters.AddWithValue("id",item.SkuId);await sku.ExecuteScalarAsync(ct);}
  }
  var lines=new List<CheckoutLine>();
  foreach(var item in items.OrderBy(x=>x.SkuId)){
   // 2026-11-27：結帳數量與商城皆由實際庫存及每組數量計算。
   var sql="""
     select p.product_name,s.sku_name,s.sku_no,s.price,coalesce(inv.stock_qty / nullif(s.units_per_sale,0),0)::integer,t.id,t.name,t.rate_percent,t.price_includes_tax,t.allow_mixed,coalesce(s.temperature_zone,'AMBIENT'),
       array(select m.shipping_method_id from cmepms.sku_shipping_method m where m.sku_id=s.id order by m.shipping_method_id),s.inventory_id,s.units_per_sale
     from cmepms.product_sku s join cmepms.product_inventory inv on inv.id=s.inventory_id join cmepms.product p on p.id=s.product_id join cmepms.product_category c on c.id=p.category_id
       join cmepms.tax_type t on t.id=s.tax_type_id
     where s.id=@id and s.is_active and p.status='ACTIVE' and c.is_active and t.is_active
     """+(lockRows?" for share of p,c,t":"");
   await using var cmd=new NpgsqlCommand(sql,connection,tx);cmd.Parameters.AddWithValue("id",item.SkuId);
   await using var r=await cmd.ExecuteReaderAsync(ct);
   if(!await r.ReadAsync(ct))throw new CheckoutException("商品已下架或尚未設定可用稅別，請聯絡管理員。");
   if(r.GetInt32(4)<item.Quantity)throw new CheckoutException("商品庫存不足，請重新確認購物車。");
   var price=r.GetDecimal(3);if(item.ExpectedUnitPrice.HasValue && item.ExpectedUnitPrice.Value!=price)throw new CheckoutException("商品售價已變更，請重新確認訂單。");
   var baseAmount=price*item.Quantity;var rate=r.GetDecimal(7);var includes=r.GetBoolean(8);
   var tax=decimal.Round(includes ? baseAmount*rate/(100m+rate) : baseAmount*rate/100m,0,MidpointRounding.AwayFromZero);
   lines.Add(new(item.SkuId,r.GetInt64(12),r.GetInt32(13),r.GetString(0),r.GetString(1),r.GetString(2),item.Quantity,price,r.GetInt64(5),r.GetString(6),rate,includes,r.GetBoolean(9),tax,includes?0:tax,r.GetString(10),r.GetFieldValue<long[]>(11)));
  }
  if(lines.Select(x=>x.TaxId).Distinct().Count()>1 && lines.Any(x=>!x.AllowMixed))throw new CheckoutException("購物車含不能混合結帳的稅別，請分開下單。");
  var options=new List<DeliveryOption>();
  await using(var cmd=new NpgsqlCommand("select id,name,temperature_zone,base_fee,free_threshold from cmepms.shipping_method where is_active order by id"+(lockRows?" for share":""),connection,tx))
  await using(var r=await cmd.ExecuteReaderAsync(ct)){while(await r.ReadAsync(ct)){var id=r.GetInt64(0);var zone=r.GetString(2);if(lines.All(x=>x.Zone==zone && (x.ShippingIds.Length==0 || x.ShippingIds.Contains(id))))options.Add(new(id,r.GetString(1),zone,r.GetDecimal(3),r.IsDBNull(4)?null:r.GetDecimal(4)));}}
  if(options.Count==0)throw new CheckoutException("商品沒有共同可用的物流，請分開下單或聯絡管理員。");
  var selected=shippingId.HasValue?options.FirstOrDefault(x=>x.Id==shippingId.Value):options[0];
  if(selected is null)throw new CheckoutException("選擇的物流已不可用，請重新選擇。");
  var subtotal=lines.Sum(x=>x.UnitPrice*x.Quantity); var discount=0m; string? appliedCode=null; string? couponKind=null; Guid? couponCampaignId=null;
  if(!string.IsNullOrWhiteSpace(couponCode)){
   appliedCode=couponCode.Trim().ToUpperInvariant();
   if(memberId is null || !System.Text.RegularExpressions.Regex.IsMatch(appliedCode,@"^[A-Z0-9]{6}$"))throw new CheckoutException("優惠碼格式無效。");
   if(lockRows && tx is not null){await using var gate=new NpgsqlCommand("select pg_advisory_xact_lock(1279677507)",connection,tx);await gate.ExecuteNonQueryAsync(ct);}
   decimal? payPercent=null;decimal? fixedAmount=null;int maxUses=0;
   await using(var coupon=new NpgsqlCommand("select pay_percent,campaign_id,max_uses_per_member from cmepms.monthly_coupon where singleton and code=@code and expires_on >= (now() at time zone 'Asia/Taipei')::date"+(lockRows?" for share":""),connection,tx)){
    coupon.Parameters.AddWithValue("code",appliedCode);
    await using var reader=await coupon.ExecuteReaderAsync(ct);if(await reader.ReadAsync(ct)){payPercent=reader.GetDecimal(0);couponCampaignId=reader.GetGuid(1);maxUses=reader.GetInt32(2);couponKind="percent";}
   }
   if(couponKind is null){
    await using var coupon=new NpgsqlCommand("select discount_amount,campaign_id,max_uses_per_member from cmepms.monthly_fixed_coupon where singleton and code=@code and expires_on >= (now() at time zone 'Asia/Taipei')::date"+(lockRows?" for share":""),connection,tx);
    coupon.Parameters.AddWithValue("code",appliedCode);
    await using var reader=await coupon.ExecuteReaderAsync(ct);if(await reader.ReadAsync(ct)){fixedAmount=reader.GetDecimal(0);couponCampaignId=reader.GetGuid(1);maxUses=reader.GetInt32(2);couponKind="fixed";}
   }
   if(couponKind is null || couponCampaignId is null)throw new CheckoutException("優惠碼無效或已過期。");
   await using(var used=new NpgsqlCommand("select count(*) from cmepms.coupon_redemption where member_id=@member and coupon_kind=@kind and campaign_id=@campaign",connection,tx)){
    used.Parameters.AddWithValue("member",memberId.Value);used.Parameters.AddWithValue("kind",couponKind);used.Parameters.AddWithValue("campaign",couponCampaignId.Value);
    if((long)(await used.ExecuteScalarAsync(ct))!>=maxUses)throw new CheckoutException("此優惠碼已達每個帳號可使用的次數上限。");
   }
   var fixedDiscounts=fixedAmount.HasValue?AllocateFixedDiscount(lines.Select(x=>x.UnitPrice*x.Quantity).ToArray(),fixedAmount.Value):null;
   for(var i=0;i<lines.Count;i++){
    var line=lines[i];var amount=line.UnitPrice*line.Quantity;
    decimal lineDiscount,lineTax;
    if(fixedDiscounts is not null){lineDiscount=fixedDiscounts[i];var discounted=amount-lineDiscount;lineTax=decimal.Round(line.IncludesTax?discounted*line.TaxRate/(100m+line.TaxRate):discounted*line.TaxRate/100m,0,MidpointRounding.AwayFromZero);}
    else (lineDiscount,lineTax)=CalculateDiscountedLine(amount,payPercent!.Value,line.TaxRate,line.IncludesTax);
    discount+=lineDiscount;lines[i]=line with {TaxAmount=lineTax,AdditionalTax=line.IncludesTax?0:lineTax};
   }
  }
  var taxTotal=lines.Sum(x=>x.TaxAmount);var additional=lines.Sum(x=>x.AdditionalTax);
  var fee=selected.FreeThreshold.HasValue && subtotal-discount>=selected.FreeThreshold.Value?0:selected.Fee;var total=subtotal-discount+additional+fee;
  if(total>9999999999.99m || subtotal>9999999999.99m || taxTotal>9999999999.99m)throw new CheckoutException("訂單金額超出範圍。");
  return new(lines,options,selected.Id,selected.Name,subtotal,taxTotal,additional,fee,total,discount,appliedCode,couponKind,couponCampaignId);
 }
}
