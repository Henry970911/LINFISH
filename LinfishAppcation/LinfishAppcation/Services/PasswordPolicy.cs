namespace LinfishAppcation.Services;

public static class PasswordPolicy
{
    public const string Message = "密碼須為 8 至 16 個字元，並包含英文大寫、小寫及數字。";

    public static bool IsValid(string? password) => password is { Length: >= 8 and <= 16 }
        && password.Any(c => c is >= 'A' and <= 'Z')
        && password.Any(c => c is >= 'a' and <= 'z')
        && password.Any(c => c is >= '0' and <= '9');
}
