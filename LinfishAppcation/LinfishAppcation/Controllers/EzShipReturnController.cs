using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LinfishAppcation.Controllers;

// Development-server proxy endpoint. Production uses the equivalent Pages Function.
[ApiController]
public sealed class EzShipReturnController(IWebHostEnvironment environment) : ControllerBase
{
    [AllowAnonymous, HttpPost("ezship-return"), RequestSizeLimit(8192)]
    public async Task<IActionResult> Return(CancellationToken ct)
    {
        if (!environment.IsDevelopment()) return NotFound();
        if (!Request.HasFormContentType) return BadRequest();
        var form = await Request.ReadFormAsync(ct);
        var names = new[] { "processID", "webPara", "stCate", "stCode", "stName", "stAddr" };
        var parameters = new List<string>();
        foreach (var name in names)
        {
            var values = form[name];
            if (values.Count != 1 || values[0] is not string value || value.Length > 200) return BadRequest();
            parameters.Add($"{name}={Uri.EscapeDataString(value)}");
        }
        Response.Headers.CacheControl = "no-store";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        return Redirect("/ezship-return.html#" + string.Join("&", parameters));
    }
}

