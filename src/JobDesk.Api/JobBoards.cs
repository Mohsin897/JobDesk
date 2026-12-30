using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace JobDesk.Api;

/// <summary>Reads the free public job feeds that Lever, Ashby and Greenhouse provide for each company.</summary>
public sealed class JobBoards(HttpClient http, IConfiguration config)
{
    public Task<List<Posting>> ReadAsync(JobSource s, CancellationToken ct) => s.Kind switch
    {
        "lever" => LeverAsync(s, ct),
        "ashby" => AshbyAsync(s, ct),
        "greenhouse" => GreenhouseAsync(s, ct),
        _ => throw new InvalidOperationException($"Unknown job board kind: {s.Kind}"),
    };

    /// <summary>Turns a careers link such as https://jobs.lever.co/acme into a board to watch.</summary>
    public static (string Kind, string Board)? Parse(string? url)
    {
        if (!Uri.TryCreate(url?.Trim(), UriKind.Absolute, out var u) || u.Scheme != "https") return null;
        var kind = u.Host switch
        {
            "jobs.lever.co" => "lever",
            "jobs.ashbyhq.com" => "ashby",
            "boards.greenhouse.io" or "job-boards.greenhouse.io" => "greenhouse",
            _ => null,
        };
        var board = Uri.UnescapeDataString(u.AbsolutePath).Split('/', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
        return kind is null || board is null || !Regex.IsMatch(board, @"^[\w .-]{1,80}$") || board is "." or ".." ? null : (kind, board);
    }

    private async Task<JsonDocument> GetAsync(string key, JobSource s, string suffix, CancellationToken ct)
    {
        var url = config[$"JobFinder:{key}"] + Uri.EscapeDataString(s.Board) + suffix;
        await using var body = await http.GetStreamAsync(url, ct);
        return await JsonDocument.ParseAsync(body, cancellationToken: ct);
    }

    private async Task<List<Posting>> LeverAsync(JobSource s, CancellationToken ct)
    {
        using var doc = await GetAsync("LeverApi", s, "?mode=json", ct);
        return [.. doc.RootElement.EnumerateArray().Select(j =>
        {
            var cat = Prop(j, "categories");
            var location = string.Join("; ", Items(cat, "allLocations").Select(x => x.GetString()).Append(Str(cat, "location")).Append(Str(j, "country") == "IN" ? "India" : "").Distinct());
            var text = Str(j, "descriptionPlain") + "\n" + string.Join("\n", Items(j, "lists").Select(l => Str(l, "text") + "\n" + Plain(Str(l, "content")))) + "\n" + Str(j, "additionalPlain");
            DateTimeOffset? posted = Prop(j, "createdAt") is { ValueKind: JsonValueKind.Number } c ? DateTimeOffset.FromUnixTimeMilliseconds(c.GetInt64()) : null;
            return new Posting(Str(j, "text"), Str(j, "hostedUrl"), location, Str(j, "workplaceType") == "remote" || SaysRemote(location), text, posted);
        })];
    }

    private async Task<List<Posting>> AshbyAsync(JobSource s, CancellationToken ct)
    {
        using var doc = await GetAsync("AshbyApi", s, "", ct);
        return [.. Items(doc.RootElement, "jobs").Where(j => Prop(j, "isListed").ValueKind != JsonValueKind.False).Select(j =>
        {
            var location = string.Join("; ", Items(j, "secondaryLocations").Select(x => Str(x, "location")).Prepend(Str(j, "location")));
            var text = Str(j, "descriptionPlain") is { Length: > 0 } t ? t : Plain(Str(j, "descriptionHtml"));
            return new Posting(Str(j, "title"), Str(j, "jobUrl"), location, Prop(j, "isRemote").ValueKind == JsonValueKind.True || SaysRemote(location), text, Date(j, "publishedAt"));
        })];
    }

    private async Task<List<Posting>> GreenhouseAsync(JobSource s, CancellationToken ct)
    {
        using var doc = await GetAsync("GreenhouseApi", s, "/jobs?content=true", ct);
        return [.. Items(doc.RootElement, "jobs").Select(j =>
        {
            // Greenhouse has no remote flag, so go by the location, the title and the text.
            var location = Str(Prop(j, "location"), "name");
            var text = Plain(WebUtility.HtmlDecode(Str(j, "content")));
            return new Posting(Str(j, "title"), Str(j, "absolute_url"), location, SaysRemote(location + " " + Str(j, "title") + " " + text), text, Date(j, "first_published"));
        })];
    }

    private static bool SaysRemote(string s) => Regex.IsMatch(s, @"\b(remote|work from (home|anywhere))\b", RegexOptions.IgnoreCase);
    private static string Plain(string html) => WebUtility.HtmlDecode(Regex.Replace(html, "<[^>]+>", " "));
    private static JsonElement Prop(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) ? v : default;
    private static string Str(JsonElement e, string name) => Prop(e, name) is { ValueKind: JsonValueKind.String } v ? v.GetString()! : "";
    private static IEnumerable<JsonElement> Items(JsonElement e, string name) => Prop(e, name) is { ValueKind: JsonValueKind.Array } v ? v.EnumerateArray() : [];
    private static DateTimeOffset? Date(JsonElement e, string name) => DateTimeOffset.TryParse(Str(e, name), out var d) ? d : null;
}
