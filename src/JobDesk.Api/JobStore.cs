using System.Text.Json;

namespace JobDesk.Api;

/// <summary>Keeps everything in one JSON file. Swap this class for EF Core if you want a database.</summary>
public sealed class JobStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly Lock _gate = new();
    private readonly string _file;
    private DeskData _data;

    public JobStore(IHostEnvironment env, IConfiguration config)
    {
        _file = Path.Combine(env.ContentRootPath, config["DataFile"] ?? Path.Combine("data", "jobdesk.json"));
        var from = File.Exists(_file) ? _file : Path.Combine(env.ContentRootPath, "seed.json");
        _data = JsonSerializer.Deserialize<DeskData>(File.ReadAllText(from), Json) ?? new DeskData();
    }

    public DeskData Read()
    {
        lock (_gate) return _data;
    }

    /// <summary>Applies a change to a copy, saves it, then makes it current. A failed save changes nothing.</summary>
    public DeskData Change(Func<DeskData, DeskData> change)
    {
        lock (_gate)
        {
            var next = change(_data with { Jobs = [.. _data.Jobs], Sources = [.. _data.Sources] });
            Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
            var temp = _file + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(next, Json));
            File.Move(temp, _file, overwrite: true);
            return _data = next;
        }
    }

    public Job? Update(string id, Func<Job, Job> change)
    {
        Job? updated = null;
        Change(d =>
        {
            var i = d.Jobs.FindIndex(j => j.Id == id);
            if (i >= 0) updated = d.Jobs[i] = change(d.Jobs[i]);
            return d;
        });
        return updated;
    }
}
