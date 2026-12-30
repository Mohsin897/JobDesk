namespace JobDesk.Api;

/// <summary>The bot: checks every watched board on a schedule, adds new matches and flags closed roles.</summary>
public sealed class JobFinder(JobStore store, JobBoards boards, IConfiguration config, ILogger<JobFinder> log) : BackgroundService
{
    private readonly SemaphoreSlim _one = new(1, 1);
    public bool Running => _one.CurrentCount == 0;

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!config.GetValue("JobFinder:Enabled", true))
            return;

        var every = TimeSpan.FromHours(
            Math.Max(1, config.GetValue("JobFinder:HoursBetweenRuns", 24)));

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));

        try
        {
            do
            {
                ct.ThrowIfCancellationRequested();

                var last = store.Read().LastRunAt;

                if (last is not null && DateTimeOffset.Now - last < every)
                    continue;

                try
                {
                    await RunAsync(ct);
                }
                catch (OperationCanceledException)
                    when (ct.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception e)
                {
                    log.LogError(e, "Job search failed");
                }

            } while (await timer.WaitForNextTickAsync(ct));
        }
        catch (OperationCanceledException)
            when (ct.IsCancellationRequested)
        {
            // Graceful cancellation during application shutdown.
        }
        finally
        {
            log.LogInformation("Job search background service stopped.");
        }
    }

    /// <summary>Returns false if a search is already running.</summary>
    public async Task<bool> RunAsync(CancellationToken ct)
    {
        if (!await _one.WaitAsync(0, ct)) return false;
        try
        {
            var now = DateTimeOffset.Now;
            var seen = new List<(JobSource Source, List<Posting> Postings)>();
            var failed = new List<string>();
            foreach (var s in store.Read().Sources)
            {
                try
                {
                    var found = await boards.ReadAsync(s, ct);
                    seen.Add((s, [.. found.Where(p => p.Url.StartsWith("https://"))]));
                }
                catch (Exception e) when (!ct.IsCancellationRequested)
                {
                    log.LogWarning("Could not read {Company}: {Error}", s.Company, e.Message);
                    failed.Add(s.Company);
                }
            }

            int added = 0, closed = 0;
            store.Change(d =>
            {
                foreach (var (s, postings) in seen)
                {
                    var open = postings.Select(p => JobMatcher.UrlKey(p.Url)).ToHashSet();
                    for (var i = 0; i < d.Jobs.Count; i++)
                    {
                        var j = d.Jobs[i];
                        if (j.SourceId != s.Id) continue;
                        if (open.Contains(JobMatcher.UrlKey(j.Url))) d.Jobs[i] = j with { Live = $"Open on {now:d MMM}" };
                        // An empty feed is more likely a fault than every role closing at once.
                        else if (open.Count > 0 && !j.Live.StartsWith("Closed")) { d.Jobs[i] = j with { Live = $"Closed on {now:d MMM}" }; closed++; }
                    }
                    var known = d.Jobs.Select(j => JobMatcher.UrlKey(j.Url)).ToHashSet();
                    foreach (var p in postings.Where(JobMatcher.IsMatch))
                        if (known.Add(JobMatcher.UrlKey(p.Url))) { d.Jobs.Add(JobMatcher.ToJob(p, s, now.Date)); added++; }
                }
                var text = $"{added} new, {closed} closed across {seen.Count} {(seen.Count == 1 ? "board" : "boards")}."
                    + (failed.Count > 0 ? $" Could not read: {string.Join(", ", failed)}." : "");
                return d with { LastRunAt = now, LastRun = text };
            });
            log.LogInformation("Search done: {Added} new, {Closed} closed, {Failed} failed", added, closed, failed.Count);
            return true;
        }
        finally { _one.Release(); }
    }
}
