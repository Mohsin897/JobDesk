namespace JobDesk.Api;

public static class JobStatus
{
    public static readonly string[] All = ["new", "queued", "applied", "interview", "closed"];
}

public sealed record Job
{
    public required string Id { get; init; }
    public required string Title { get; init; }
    public required string Company { get; init; }
    public required string Url { get; init; }
    public bool Auto { get; init; }
    public int Fit { get; init; }
    public string Why { get; init; } = "";
    public string Exp { get; init; } = "";
    public string Pay { get; init; } = "";
    public string Posted { get; init; } = "";
    public string Live { get; init; } = "";
    public string Check { get; init; } = "";
    public string Found { get; init; } = "";
    public string[] Skills { get; init; } = [];
    public string Status { get; init; } = "new";
    public string Note { get; init; } = "";
    /// <summary>The watched board this came from, so it can be marked closed when it disappears.</summary>
    public string? SourceId { get; init; }
}

/// <summary>A company job board the finder checks. Kind is lever, ashby or greenhouse.</summary>
public sealed record JobSource(string Id, string Kind, string Board, string Company, string Note = "");

public sealed record DeskData
{
    public List<Job> Jobs { get; init; } = [];
    public List<JobSource> Sources { get; init; } = [];
    public DateTimeOffset? LastRunAt { get; init; }
    public string LastRun { get; init; } = "";
}

/// <summary>A posting as read from a job board, before matching.</summary>
public sealed record Posting(string Title, string Url, string Location, bool Remote, string Text, DateTimeOffset? Posted);

public sealed record JobUpdate(string? Status, string? Note);
public sealed record NewJob(string? Title, string? Company, string? Url);
public sealed record NewSource(string? Url, string? Company);
public sealed record ApplyResult(string Id, string Status, string? Note);
public sealed record ApplyResults(List<ApplyResult>? Results);
