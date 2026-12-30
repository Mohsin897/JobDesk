import type { Desk, Job, Source, Status } from "./api";

// The GitHub Pages version has no server. Jobs come from a file that GitHub Actions refreshes,
// and your statuses, notes and added jobs stay in this browser.
const KEY = "jobdesk";
type Mine = { track: Record<string, { status?: Status; note?: string }>; jobs: Job[] };

const read = (): Mine => {
  try { return { track: {}, jobs: [], ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; }
  catch { return { track: {}, jobs: [] }; }
};
const write = (mine: Mine) => {
  try { localStorage.setItem(KEY, JSON.stringify(mine)); }
  catch { throw new Error("This browser is blocking saved data, so that change wasn't kept."); }
};
const autoHost = /^https:\/\/(jobs\.lever\.co|jobs\.ashbyhq\.com|apply\.workable\.com|[a-z0-9-]+\.applytojob\.com|(job-)?boards\.greenhouse\.io)\//;
const serverOnly = async (): Promise<never> => { throw new Error("Only the version on your computer can do that."); };

export const pagesApi = {
  async state(): Promise<Desk> {
    const r = await fetch("./data/jobdesk.json", { cache: "no-cache" }).catch(() => null);
    if (!r?.ok) throw new Error("Couldn't load the jobs. Refresh the page to try again.");
    const desk = (await r.json()) as Desk;
    const mine = read();
    const jobs = [...mine.jobs, ...desk.jobs].map((j) => ({ ...j, ...mine.track[j.id] }));
    return { ...desk, jobs, running: false };
  },
  async update(id: string, change: { status?: Status; note?: string }): Promise<void> {
    const mine = read();
    mine.track[id] = { ...mine.track[id], ...change };
    write(mine);
  },
  async addJob(job: { title: string; company: string; url: string }): Promise<void> {
    if (!job.url.startsWith("https://")) throw new Error("Add a full link that starts with https://");
    const mine = read();
    if ((await pagesApi.state()).jobs.some((j) => j.url === job.url)) throw new Error("That job is already on your list.");
    mine.jobs.push({
      ...job, id: "mine-" + Date.now().toString(36), auto: autoHost.test(job.url), fit: 3, why: "Added by you.",
      exp: "", pay: "", posted: "", live: "", check: "", found: new Date().toLocaleDateString("en-CA"), skills: [], status: "new", note: "",
    });
    write(mine);
  },
  addSource: serverOnly as (source: { url: string; company: string }) => Promise<Source>,
  removeSource: serverOnly as (id: string) => Promise<void>,
  search: serverOnly as () => Promise<void>,
};
