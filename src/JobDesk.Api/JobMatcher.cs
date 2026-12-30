using System.Text.RegularExpressions;

namespace JobDesk.Api;

/// <summary>Decides which postings are remote-from-India .NET roles and scores them. Tune your search here.</summary>
public static partial class JobMatcher
{
    [GeneratedRegex(@"(?<![\w.])(?:asp)?\.net(?![\w])|\bdotnet\b|\bc#", RegexOptions.IgnoreCase)]
    private static partial Regex DotNet();

    [GeneratedRegex(@"engineer|developer|architect|full[ -]?stack|programmer|tech(nical)? lead", RegexOptions.IgnoreCase)]
    private static partial Regex Role();

    [GeneratedRegex(@"\b(manager|director|sales|support|recruit\w*|solutions? engineer|qa|quality|test(er|ing)?|sdet|intern|data engineer|salesforce)\b", RegexOptions.IgnoreCase)]
    private static partial Regex NotMyRole();

    [GeneratedRegex(@"\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|noida|gurgaon|gurugram|delhi|kolkata|ahmedabad|kochi)\b", RegexOptions.IgnoreCase)]
    private static partial Regex India();

    [GeneratedRegex(@"\bfull[ -]?stack\b", RegexOptions.IgnoreCase)]
    private static partial Regex FullStack();

    [GeneratedRegex(@"(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2})?\s*years?", RegexOptions.IgnoreCase)]
    private static partial Regex Years();

    private static readonly (string Name, Regex Pattern)[] Skills =
    [
        ("C#", new(@"\bc#", RegexOptions.IgnoreCase)),
        ("ASP.NET", new(@"\basp\.net", RegexOptions.IgnoreCase)),
        (".NET", new(@"(?<![\w])\.net\b", RegexOptions.IgnoreCase)),
        ("React", new(@"\breact(\.?js)?\b", RegexOptions.IgnoreCase)),
        ("Angular", new(@"\bangular(js)?\b", RegexOptions.IgnoreCase)),
        ("TypeScript", new(@"\btypescript\b", RegexOptions.IgnoreCase)),
        ("Azure", new(@"\bazure\b", RegexOptions.IgnoreCase)),
        ("AWS", new(@"\baws\b", RegexOptions.IgnoreCase)),
        ("SQL", new(@"\b(t-)?sql\b", RegexOptions.IgnoreCase)),
        ("Microservices", new(@"\bmicro-?services?\b", RegexOptions.IgnoreCase)),
        ("Kafka", new(@"\bkafka\b", RegexOptions.IgnoreCase)),
        ("RabbitMQ", new(@"\brabbitmq\b", RegexOptions.IgnoreCase)),
        ("Docker", new(@"\bdocker\b", RegexOptions.IgnoreCase)),
        ("Kubernetes", new(@"\bkubernetes\b", RegexOptions.IgnoreCase)),
    ];

    public static bool IsMatch(Posting p) =>
        p.Remote && India().IsMatch(p.Location)
        && Role().IsMatch(p.Title) && !NotMyRole().IsMatch(p.Title)
        && DotNet().IsMatch(p.Title + "\n" + p.Text);

    public static Job ToJob(Posting p, JobSource s, DateTime today)
    {
        var all = p.Title + "\n" + p.Text;
        var skills = Skills.Where(x => x.Pattern.IsMatch(all)).Select(x => x.Name).ToArray();
        var front = skills.Contains("React") || skills.Contains("Angular");
        var full = FullStack().IsMatch(all);
        var named = DotNet().IsMatch(p.Title);
        var fit = 2 + (front ? 1 : 0) + (full ? 1 : 0) + (named ? 1 : 0);
        var years = Years().Match(p.Text);

        return new Job
        {
            Id = MakeId(s.Company, p.Title, p.Url),
            Title = p.Title.Trim(),
            Company = s.Company,
            Url = p.Url,
            Auto = AutoApply.Supports(p.Url),
            Fit = fit,
            Why = (full, front) switch
            {
                (true, true) => "Full stack .NET with a modern front end.",
                (_, true) => "Uses .NET with a modern front end.",
                (true, _) => "Full stack role that uses .NET.",
                _ => "Mentions .NET or C#. Probably leans backend.",
            },
            Exp = years.Success ? years.Value.Trim() : "",
            Posted = p.Posted is { } d ? $"Posted {d:d MMM yyyy}" : "",
            Live = $"Open on {today:d MMM}",
            Check = s.Note,
            Found = $"{today:yyyy-MM-dd}",
            Skills = skills,
            SourceId = s.Id,
        };
    }

    public static string MakeId(string company, string title, string url)
    {
        var slug = Regex.Replace($"{company}-{title}".ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
        var hash = Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(UrlKey(url))))[..6];
        return $"{(slug.Length > 60 ? slug[..60].Trim('-') : slug)}-{hash}";
    }

    /// <summary>The same posting always gives the same key, whatever tracking or /apply suffix its link carries.</summary>
    public static string UrlKey(string url)
    {
        var u = new Uri(url);
        var path = Regex.Replace(u.AbsolutePath.TrimEnd('/'), "/(apply|application)$", "");
        var gh = Regex.Match(u.Query, @"[?&]gh_jid=(\d+)");
        return (u.Host + path + (gh.Success ? "#" + gh.Groups[1].Value : "")).ToLowerInvariant();
    }
}

public static partial class AutoApply
{
    // Keep in step with HOSTS in auto-apply/form.mjs.
    [GeneratedRegex(@"^(jobs\.lever\.co|jobs\.ashbyhq\.com|apply\.workable\.com|[a-z0-9-]+\.applytojob\.com|(job-)?boards\.greenhouse\.io)$")]
    private static partial Regex Hosts();

    public static bool Supports(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == "https" && Hosts().IsMatch(u.Host);
}
