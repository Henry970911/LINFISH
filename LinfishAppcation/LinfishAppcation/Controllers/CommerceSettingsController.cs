using LinfishAppcation.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Security.Cryptography;

namespace LinfishAppcation.Controllers;

[ApiController,Route("api/admin/settings"),Authorize(Roles="admin")]
public sealed class CommerceSettingsController(AppDbContext db):ControllerBase
{
 private NpgsqlConnection Connection=>(NpgsqlConnection)db.Database.GetDbConnection();
 public sealed record TaxInput(string? Name,decimal RatePercent,bool PriceIncludesTax,bool AllowMixed,bool IsActive);
 public sealed record ShippingInput(string? Name,string? TemperatureZone,decimal BaseFee,decimal? FreeThreshold,bool IsActive);
 public sealed record ActiveInput(bool? IsActive, bool? ExpectedActive);
 public sealed record CouponInput(decimal PayPercent, DateOnly? ExpiresOn, int? MaxUses, bool ResetUses);
 public sealed record FixedCouponInput(decimal DiscountAmount, DateOnly? ExpiresOn, int? MaxUses, bool ResetUses);
 public sealed record CouponRulesInput(string? ExpectedCode, Guid? ExpectedCampaignId, DateOnly? ExpiresOn, int? MaxUses);

 [HttpGet("coupon")]
 public Task<IActionResult> Coupon(CancellationToken ct) => ReadCoupon(false,ct);
 [HttpGet("fixed-coupon")]
 public Task<IActionResult> FixedCoupon(CancellationToken ct) => ReadCoupon(true,ct);

 private async Task<IActionResult> ReadCoupon(bool fixedAmount,CancellationToken ct)
 {
  await Connection.OpenAsync(ct);
  var table=fixedAmount?"cmepms.monthly_fixed_coupon":"cmepms.monthly_coupon";
  var valueColumn=fixedAmount?"discount_amount":"pay_percent";
  await using var cmd=new NpgsqlCommand($"select code,{valueColumn},to_char(expires_on,'YYYY-MM-DD'),max_uses_per_member,campaign_id,expires_on >= (now() at time zone 'Asia/Taipei')::date from {table} where singleton",Connection);
  await using var r=await cmd.ExecuteReaderAsync(ct);
  if(!await r.ReadAsync(ct))return Ok((object?)null);
  if(fixedAmount)return Ok(new {code=r.GetString(0),discountAmount=r.GetDecimal(1),expiresOn=r.GetString(2),maxUses=r.GetInt32(3),campaignId=r.GetGuid(4),isActive=r.GetBoolean(5)});
  return Ok(new {code=r.GetString(0),payPercent=r.GetDecimal(1),expiresOn=r.GetString(2),maxUses=r.GetInt32(3),campaignId=r.GetGuid(4),isActive=r.GetBoolean(5)});
 }

 [HttpPost("coupon")]
 public Task<IActionResult> GenerateCoupon(CouponInput input,CancellationToken ct)
 {
  if(input.PayPercent is <= 0 or >= 100 || decimal.Round(input.PayPercent,2)!=input.PayPercent)return Task.FromResult<IActionResult>(BadRequest(new{message="請輸入大於 0 且小於 100 的付款百分比（最多兩位小數）。"}));
  return GenerateCouponCore(false,input.PayPercent,input.ExpiresOn,input.MaxUses,input.ResetUses,ct);
 }

 [HttpPost("fixed-coupon")]
 public Task<IActionResult> GenerateFixedCoupon(FixedCouponInput input,CancellationToken ct)
 {
  if(input.DiscountAmount<=0 || input.DiscountAmount>9999999999.99m || decimal.Round(input.DiscountAmount,2)!=input.DiscountAmount)return Task.FromResult<IActionResult>(BadRequest(new{message="請輸入大於 0 的折抵金額，最多兩位小數。"}));
  return GenerateCouponCore(true,input.DiscountAmount,input.ExpiresOn,input.MaxUses,input.ResetUses,ct);
 }

 private async Task<IActionResult> GenerateCouponCore(bool fixedAmount,decimal value,DateOnly? expiresOn,int? maxUses,bool resetUses,CancellationToken ct)
 {
  if(expiresOn is null || maxUses is null or < 1 or > 1000000)return BadRequest(new{message="請設定到期日及每個帳號可使用次數（1 至 1000000 次）。"});
  await Connection.OpenAsync(ct); await using var tx=await Connection.BeginTransactionAsync(ct);
  await LockCoupons(tx,ct);
  if(await IsPastDate(expiresOn.Value,tx,ct))return BadRequest(new{message="到期日不能早於台灣時間今天。"});
  var table=fixedAmount?"cmepms.monthly_fixed_coupon":"cmepms.monthly_coupon";
  var otherTable=fixedAmount?"cmepms.monthly_coupon":"cmepms.monthly_fixed_coupon";
  var valueColumn=fixedAmount?"discount_amount":"pay_percent";
  Guid campaignId;
  await using(var existing=new NpgsqlCommand($"select campaign_id from {table} where singleton for update",Connection,tx)){
   var previous=await existing.ExecuteScalarAsync(ct);
   campaignId=!resetUses && previous is Guid oldId ? oldId : Guid.NewGuid();
  }
  const string alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for(var attempt=0;attempt<20;attempt++){
   var chars=new char[6];for(var i=0;i<chars.Length;i++)chars[i]=alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)];
   if(!chars.Any(char.IsDigit) || !chars.Any(char.IsLetter))continue;
   var code=new string(chars);
   var sql=$"insert into {table}(singleton,code,{valueColumn},valid_month,created_at,expires_on,max_uses_per_member,campaign_id) select true,@code,@value,date_trunc('month',now() at time zone 'Asia/Taipei')::date,now(),@expires,@max,@campaign where not exists(select 1 from {otherTable} where code=@code) on conflict(singleton) do update set code=excluded.code,{valueColumn}=excluded.{valueColumn},valid_month=excluded.valid_month,created_at=now(),expires_on=excluded.expires_on,max_uses_per_member=excluded.max_uses_per_member,campaign_id=excluded.campaign_id where {table}.code<>excluded.code returning code";
   await using var cmd=new NpgsqlCommand(sql,Connection,tx);
   cmd.Parameters.AddWithValue("code",code);cmd.Parameters.AddWithValue("value",value);cmd.Parameters.AddWithValue("expires",expiresOn.Value);cmd.Parameters.AddWithValue("max",maxUses.Value);cmd.Parameters.AddWithValue("campaign",campaignId);
   if(await cmd.ExecuteScalarAsync(ct) is not null){await tx.CommitAsync(ct);return Ok(new{code});}
  }
  return Conflict(new{message="無法產生新的優惠碼，請再試一次。"});
 }

 [HttpPatch("coupon/rules")]
 public Task<IActionResult> UpdateCouponRules(CouponRulesInput input,CancellationToken ct) => UpdateCouponRulesCore(false,input,ct);
 [HttpPatch("fixed-coupon/rules")]
 public Task<IActionResult> UpdateFixedCouponRules(CouponRulesInput input,CancellationToken ct) => UpdateCouponRulesCore(true,input,ct);

 private async Task<IActionResult> UpdateCouponRulesCore(bool fixedAmount,CouponRulesInput input,CancellationToken ct)
 {
  if(input.ExpiresOn is null || input.MaxUses is null or < 1 or > 1000000 || input.ExpectedCampaignId is null || string.IsNullOrWhiteSpace(input.ExpectedCode))return BadRequest(new{message="請檢查優惠碼、到期日和每個帳號可使用次數。"});
  await Connection.OpenAsync(ct);await using var tx=await Connection.BeginTransactionAsync(ct);await LockCoupons(tx,ct);
  if(await IsPastDate(input.ExpiresOn.Value,tx,ct))return BadRequest(new{message="到期日不能早於台灣時間今天。"});
  var table=fixedAmount?"cmepms.monthly_fixed_coupon":"cmepms.monthly_coupon";
  await using var cmd=new NpgsqlCommand($"update {table} set expires_on=@expires,max_uses_per_member=@max where singleton and code=@code and campaign_id=@campaign returning code",Connection,tx);
  cmd.Parameters.AddWithValue("expires",input.ExpiresOn.Value);cmd.Parameters.AddWithValue("max",input.MaxUses.Value);cmd.Parameters.AddWithValue("code",input.ExpectedCode);cmd.Parameters.AddWithValue("campaign",input.ExpectedCampaignId.Value);
  if(await cmd.ExecuteScalarAsync(ct) is null)return Conflict(new{message="優惠碼已變更，請重新整理後再試。"});
  await tx.CommitAsync(ct);return NoContent();
 }

 private async Task<bool> IsPastDate(DateOnly date,NpgsqlTransaction tx,CancellationToken ct)
 {
  await using var cmd=new NpgsqlCommand("select @date < (now() at time zone 'Asia/Taipei')::date",Connection,tx);cmd.Parameters.AddWithValue("date",date);return (bool)(await cmd.ExecuteScalarAsync(ct))!;
 }
 private async Task LockCoupons(NpgsqlTransaction tx,CancellationToken ct)
 {
  await using var cmd=new NpgsqlCommand("select pg_advisory_xact_lock(1279677507)",Connection,tx);await cmd.ExecuteNonQueryAsync(ct);
 }

 [HttpPatch("taxes/{id:long}/active")]
 public Task<IActionResult> SetTaxActive(long id, ActiveInput input, CancellationToken ct) => SetActive("cmepms.tax_type", id, input, ct);
 [HttpPatch("shipping/{id:long}/active")]
 public Task<IActionResult> SetShippingActive(long id, ActiveInput input, CancellationToken ct) => SetActive("cmepms.shipping_method", id, input, ct);
 private async Task<IActionResult> SetActive(string table, long id, ActiveInput input, CancellationToken ct)
 {
  if (input.IsActive is null || input.ExpectedActive is null || input.IsActive == input.ExpectedActive) return BadRequest(new { message = "請檢查啟用狀態。" });
  await Connection.OpenAsync(ct);
  await using var cmd = new NpgsqlCommand($"update {table} set is_active=@active, upd_date=now() where id=@id and is_active=@expected", Connection);
  cmd.Parameters.AddWithValue("active", input.IsActive.Value); cmd.Parameters.AddWithValue("expected", input.ExpectedActive.Value); cmd.Parameters.AddWithValue("id", id);
  return await cmd.ExecuteNonQueryAsync(ct) == 1 ? NoContent() : Conflict(new { message = "設定已變更或不存在，請重新確認。" });
 }

 [HttpGet("taxes")]
 public async Task<IActionResult> Taxes(CancellationToken ct){await Connection.OpenAsync(ct);await using var cmd=new NpgsqlCommand("select id,name,rate_percent,price_includes_tax,allow_mixed,is_active from cmepms.tax_type order by id",Connection);await using var r=await cmd.ExecuteReaderAsync(ct);var rows=new List<object>();while(await r.ReadAsync(ct))rows.Add(new{id=r.GetInt64(0),name=r.GetString(1),ratePercent=r.GetDecimal(2),priceIncludesTax=r.GetBoolean(3),allowMixed=r.GetBoolean(4),isActive=r.GetBoolean(5)});return Ok(rows);}
 [HttpPost("taxes"),HttpPut("taxes/{id:long}")]
 public async Task<IActionResult> SaveTax(long? id,TaxInput input,CancellationToken ct){var name=input.Name?.Trim();if(string.IsNullOrWhiteSpace(name)||name.Length>100||input.RatePercent<0||input.RatePercent>100||decimal.Round(input.RatePercent,4)!=input.RatePercent)return BadRequest(new{message="請檢查稅別名稱與稅率。"});await Connection.OpenAsync(ct);var sql=id is null?"insert into cmepms.tax_type(name,rate_percent,price_includes_tax,allow_mixed,is_active) values(@name,@rate,@included,@mixed,@active) returning id":"update cmepms.tax_type set name=@name,rate_percent=@rate,price_includes_tax=@included,allow_mixed=@mixed,is_active=@active,upd_date=now() where id=@id returning id";await using var cmd=new NpgsqlCommand(sql,Connection);cmd.Parameters.AddWithValue("name",name);cmd.Parameters.AddWithValue("rate",input.RatePercent);cmd.Parameters.AddWithValue("included",input.PriceIncludesTax);cmd.Parameters.AddWithValue("mixed",input.AllowMixed);cmd.Parameters.AddWithValue("active",input.IsActive);if(id.HasValue)cmd.Parameters.AddWithValue("id",id.Value);try{var result=await cmd.ExecuteScalarAsync(ct);return result is null?NotFound():Ok(new{id=(long)result});}catch(PostgresException e)when(e.SqlState==PostgresErrorCodes.UniqueViolation){return Conflict(new{message="稅別名稱已存在。"});}}

 [HttpGet("shipping")]
 public async Task<IActionResult> Shipping(CancellationToken ct){await Connection.OpenAsync(ct);await using var cmd=new NpgsqlCommand("select id,name,temperature_zone,base_fee,free_threshold,is_active from cmepms.shipping_method order by id",Connection);await using var r=await cmd.ExecuteReaderAsync(ct);var rows=new List<object>();while(await r.ReadAsync(ct))rows.Add(new{id=r.GetInt64(0),name=r.GetString(1),temperatureZone=r.GetString(2),baseFee=r.GetDecimal(3),freeThreshold=r.IsDBNull(4)?(decimal?)null:r.GetDecimal(4),isActive=r.GetBoolean(5)});return Ok(rows);}
 [HttpPost("shipping"),HttpPut("shipping/{id:long}")]
 public async Task<IActionResult> SaveShipping(long? id,ShippingInput input,CancellationToken ct){var name=input.Name?.Trim();if(string.IsNullOrWhiteSpace(name)||name.Length>100||input.TemperatureZone is not ("AMBIENT" or "CHILLED" or "FROZEN")||input.BaseFee<0||input.BaseFee>9999999999.99m||decimal.Round(input.BaseFee,2)!=input.BaseFee||input.FreeThreshold is < 0 or > 9999999999.99m||(input.FreeThreshold.HasValue&&decimal.Round(input.FreeThreshold.Value,2)!=input.FreeThreshold.Value))return BadRequest(new{message="請檢查物流名稱、溫層與運費。"});await Connection.OpenAsync(ct);var sql=id is null?"insert into cmepms.shipping_method(name,temperature_zone,base_fee,free_threshold,is_active) values(@name,@zone,@fee,@threshold,@active) returning id":"update cmepms.shipping_method set name=@name,temperature_zone=@zone,base_fee=@fee,free_threshold=@threshold,is_active=@active,upd_date=now() where id=@id returning id";await using var cmd=new NpgsqlCommand(sql,Connection);cmd.Parameters.AddWithValue("name",name);cmd.Parameters.AddWithValue("zone",input.TemperatureZone!);cmd.Parameters.AddWithValue("fee",input.BaseFee);cmd.Parameters.Add("threshold",NpgsqlTypes.NpgsqlDbType.Numeric).Value=(object?)input.FreeThreshold ?? DBNull.Value;cmd.Parameters.AddWithValue("active",input.IsActive);if(id.HasValue)cmd.Parameters.AddWithValue("id",id.Value);try{var result=await cmd.ExecuteScalarAsync(ct);return result is null?NotFound():Ok(new{id=(long)result});}catch(PostgresException e)when(e.SqlState==PostgresErrorCodes.UniqueViolation){return Conflict(new{message="物流名稱已存在。"});}}
}
