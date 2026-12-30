using JobDesk.Api;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton<JobStore>();
builder.Services.AddHttpClient("boards", c =>
{
    c.Timeout = TimeSpan.FromSeconds(60);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("JobDesk/1.0");
});
builder.Services.AddSingleton(sp => new JobBoards(sp.GetRequiredService<IHttpClientFactory>().CreateClient("boards"), sp.GetRequiredService<IConfiguration>()));
builder.Services.AddSingleton<JobFinder>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<JobFinder>());

var app = builder.Build();

// GitHub Actions uses this: search once, save the results, and stop.
if (app.Configuration.GetValue<bool>("RunOnce"))
{
    await app.Services.GetRequiredService<JobFinder>().RunAsync(CancellationToken.None);
    return;
}

app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");

api.MapGet("/state", (JobStore store, JobFinder finder) =>
{
    var d = store.Read();
    return new { d.Jobs, d.Sources, d.LastRunAt, d.LastRun, finder.Running };
});

api.MapPatch("/jobs/{id}", (string id, JobUpdate u, JobStore store) =>
{
    if (u.Status is not null && !JobStatus.All.Contains(u.Status)) return Results.BadRequest("Unknown status.");
    var job = store.Update(id, j => j with { Status = u.Status ?? j.Status, Note = u.Note ?? j.Note });
    return job is null ? Results.NotFound() : Results.Ok(job);
});

api.MapPost("/jobs", (NewJob n, JobStore store) =>
{
    if (string.IsNullOrWhiteSpace(n.Title) || string.IsNullOrWhiteSpace(n.Company)) return Results.BadRequest("Add a title and a company.");
    if (!Uri.TryCreate(n.Url?.Trim(), UriKind.Absolute, out var u) || u.Scheme != "https") return Results.BadRequest("Add a full link that starts with https://");
    var url = u.ToString();
    var job = new Job
    {
        Id = JobMatcher.MakeId(n.Company, n.Title, url), Title = n.Title.Trim(), Company = n.Company.Trim(), Url = url,
        Auto = AutoApply.Supports(url), Fit = 3, Why = "Added by you.", Found = $"{DateTime.Today:yyyy-MM-dd}",
    };
    var added = false;
    store.Change(d =>
    {
        if (!d.Jobs.Any(j => JobMatcher.UrlKey(j.Url) == JobMatcher.UrlKey(url))) { d.Jobs.Add(job); added = true; }
        return d;
    });
    return added ? Results.Ok(job) : Results.Conflict("That job is already on your list.");
});

api.MapPost("/sources", (NewSource n, JobStore store) =>
{
    if (JobBoards.Parse(n.Url) is not { } b) return Results.BadRequest("Paste a careers link from jobs.lever.co, jobs.ashbyhq.com or boards.greenhouse.io.");
    var s = new JobSource($"{b.Kind}-{b.Board}".ToLowerInvariant(), b.Kind, b.Board, string.IsNullOrWhiteSpace(n.Company) ? b.Board : n.Company.Trim());
    var added = false;
    store.Change(d =>
    {
        if (d.Sources.All(x => x.Id != s.Id)) { d.Sources.Add(s); added = true; }
        return d;
    });
    return added ? Results.Ok(s) : Results.Conflict("You already watch that board.");
});

api.MapDelete("/sources/{id}", (string id, JobStore store) =>
{
    store.Change(d => { d.Sources.RemoveAll(s => s.Id == id); return d; });
    return Results.NoContent();
});

// Not tied to the request, so closing the page doesn't stop a search halfway.
api.MapPost("/search", async (JobFinder finder, IHostApplicationLifetime life) =>
    await finder.RunAsync(life.ApplicationStopping) ? Results.NoContent() : Results.Conflict("A search is already running."));

// Used by the auto-apply tool.
api.MapGet("/queue", (JobStore store) => new
{
    Jobs = store.Read().Jobs.Where(j => j.Status == "queued" && j.Auto && !j.Live.StartsWith("Closed")).Select(j => new { j.Id, j.Title, j.Company, j.Url }),
});

api.MapPost("/results", (ApplyResults r, JobStore store) =>
{
    var applied = 0;
    foreach (var x in r.Results ?? [])
        store.Update(x.Id, j =>
        {
            if (x.Status != "submitted") return j with { Check = x.Note is { Length: > 0 } ? "Auto-apply: " + x.Note : j.Check };
            if (j.Status is not ("new" or "queued")) return j;
            applied++;
            return j with { Status = "applied" };
        });
    return new { applied };
});

api.MapFallback(() => Results.NotFound());
app.MapFallbackToFile("index.html");
app.Run();
