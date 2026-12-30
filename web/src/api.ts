import { pagesApi } from "./pagesApi";

export type Status = "new" | "queued" | "applied" | "interview" | "closed";

export interface Job {
  id: string; title: string; company: string; url: string; auto: boolean; fit: number;
  why: string; exp: string; pay: string; posted: string; live: string; check: string; found: string;
  skills: string[]; status: Status; note: string;
}
export interface Source { id: string; kind: string; board: string; company: string }
export interface Desk { jobs: Job[]; sources: Source[]; lastRunAt: string | null; lastRun: string; running: boolean }

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch("/api" + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("The API isn't answering. Check that it's still running.");
  }
  if (r.status === 204) return undefined as T;
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(typeof data === "string" ? data : `Request failed (${r.status}).`);
  return data as T;
}

/** True in the GitHub Pages build, which has no server. */
export const onPages = import.meta.env.MODE === "pages";

const serverApi = {
  state: () => call<Desk>("/state"),
  update: (id: string, change: { status?: Status; note?: string }) => call<Job>(`/jobs/${encodeURIComponent(id)}`, "PATCH", change),
  addJob: (job: { title: string; company: string; url: string }) => call<Job>("/jobs", "POST", job),
  addSource: (source: { url: string; company: string }) => call<Source>("/sources", "POST", source),
  removeSource: (id: string) => call<void>(`/sources/${encodeURIComponent(id)}`, "DELETE"),
  search: () => call<void>("/search", "POST"),
};

export const api = onPages ? pagesApi : serverApi;
