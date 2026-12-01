namespace LinfishAppcation.Entities;

public sealed class LoginRecord
{
    public long Id { get; set; }

    public string UserNo { get; set; } = string.Empty;

    public string Email { get; set; } = string.Empty;

    public DateTime LoggedInAt { get; set; }
}
