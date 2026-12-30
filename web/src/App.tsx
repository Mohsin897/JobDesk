import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, onPages, type Desk, type Job, type Status } from "./api";
import { JobCard } from "./JobCard";
import { QueueFiles } from "./QueueFiles";

const TABS: [Status, string][] = [["new", "To review"], ["queued", "Queued"], ["applied", "Applied"], ["interview", "Interview"], ["closed", "Closed"]];

const ORDER: Record<string, (a: Job, b: Job) => number> = {
  fit: (a, b) => b.fit - a.fit,
  new: (a, b) => b.found.localeCompare(a.found),
  company: (a, b) => a.company.localeCompare(b.company),
};

export function App() {
  const [desk, setDesk] = useState<Desk | null>(null);
  const [tab, setTab] = useState<Status>("new");
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState("");
  const [sort, setSort] = useState("fit");
  const [message, setMessage] = useState("");
  const [searching, setSearching] = useState(false);

  const load = useCallback(async () => {
    try { setDesk(await api.state()); } catch (e) { setMessage((e as Error).message); }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, [load]);

  /** Runs a change, shows what went wrong if it fails, and refreshes either way. */
  const act = async (work: () => Promise<unknown>, done = "") => {
    try { await work(); setMessage(done); return true; }
    catch (e) { setMessage((e as Error).message); return false; }
    finally { await load(); }
  };

  const search = async () => {
    setSearching(true);
    await act(api.search, "Search finished.");
    setSearching(false);
  };

  const submit = (send: (values: Record<string, string>) => Promise<unknown>, done: string) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (await act(() => send(values), done)) form.reset();
  };

  const jobs = desk?.jobs ?? [];
  const shown = jobs
    .filter((j) => j.status === tab && (!method || (method === "auto") === j.auto))
    .filter((j) => [j.title, j.company, j.why, ...j.skills].join(" ").toLowerCase().includes(query.toLowerCase()))
    .sort(ORDER[sort]);
  const queued = jobs.filter((j) => j.status === "queued");
  const busy = searching || !!desk?.running;

  return (
    <>
      <header className="band top"><div className="in">
        <div className="head">
          <div>
            <h1>Remote .NET job desk</h1>
            <p>{!desk ? "Loading your jobs…" : desk.lastRunAt ? `Last search ${new Date(desk.lastRunAt).toLocaleString()}: ${desk.lastRun}` : "No search has run yet."}</p>
          </div>
          {!onPages && <button onClick={search} disabled={busy}>{busy ? "Searching…" : "Search now"}</button>}
        </div>
        <div className="tabs">
          {TABS.map(([key, name]) => (
            <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}><b>{jobs.filter((j) => j.status === key).length}</b>{name}</button>
          ))}
        </div>
      </div></header>

      <main className="band"><div className="in">
        {onPages && <p className="tags">Your statuses and notes are saved only in this browser. New jobs are added once a day.</p>}
        <p className="message" role="status">{message}</p>
        <div className="tools">
          <label>Search<input type="search" placeholder="Company, skill, title" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <label>Apply method<select value={method} onChange={(e) => setMethod(e.target.value)}><option value="">All</option><option value="auto">Auto-apply ready</option><option value="manual">Apply by hand</option></select></label>
          <label>Sort<select value={sort} onChange={(e) => setSort(e.target.value)}><option value="fit">Best fit</option><option value="new">Newest found</option><option value="company">Company</option></select></label>
        </div>
        {shown.map((job) => <JobCard key={job.id} job={job} onChange={(c) => act(() => api.update(job.id, c))} />)}
        {desk && !shown.length && <p className="empty">{query || method ? "No jobs match these filters." : "Nothing here yet."}</p>}
      </div></main>

      <section className="band auto"><div className="in cols">
        <div>
          <h2>Auto-apply</h2>
          <p>{queued.length ? `${queued.length} queued: ${queued.map((j) => j.company).join(", ")}.` : "Nothing queued yet."}</p>
          <ol>
            <li>Queue the roles you want{onPages && ", then download the queue into the auto-apply folder"}.</li>
            <li>In the auto-apply folder, run <code>npm run review</code> to check each form, or <code>npm run auto</code> to submit the complete ones.</li>
            <li>{onPages ? "Load results.json here to move submitted roles to Applied." : "Submitted roles move to Applied here by themselves."}</li>
          </ol>
          {onPages && <QueueFiles queued={queued} act={act} />}
        </div>
        <form onSubmit={submit((v) => api.addJob({ title: v.title, company: v.company, url: v.url }), "Job added.")}>
          <h2>Add a job yourself</h2>
          <label>Title<input name="title" required /></label>
          <label>Company<input name="company" required /></label>
          <label>Link<input name="url" type="url" placeholder="https://" required /></label>
          <button className="go">Add job</button>
        </form>
      </div></section>

      <section className="band"><div className="in cols">
        <div>
          <h2>Companies the bot watches</h2>
          <ul className="sources">
            {desk?.sources.map((s) => (
              <li key={s.id}><span>{s.company}<small>{s.kind}</small></span>{!onPages && <button onClick={() => act(() => api.removeSource(s.id))} aria-label={`Stop watching ${s.company}`}>Remove</button>}</li>
            ))}
          </ul>
        </div>
        {!onPages && <form onSubmit={submit((v) => api.addSource({ url: v.url, company: v.company }), "Company added. Press Search now to check it.")}>
          <h2>Watch another company</h2>
          <label>Careers link<input name="url" type="url" placeholder="https://jobs.lever.co/company" required /></label>
          <label>Company name<input name="company" /></label>
          <button className="go">Watch company</button>
        </form>}
      </div></section>
    </>
  );
}
