import type { ChangeEvent } from "react";
import { api, type Job } from "./api";

interface Props { queued: Job[]; act: (work: () => Promise<unknown>, done?: string) => Promise<boolean> }

/** Moves the queue to the auto-apply tool and its results back, for the version without a server. */
export function QueueFiles({ queued, act }: Props) {
  const ready = queued.filter((j) => j.auto);

  const download = () => {
    const jobs = ready.map(({ id, title, company, url }) => ({ id, title, company, url }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ jobs }, null, 2)], { type: "application/json" }));
    a.download = "queue.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    await act(async () => {
      let rows: { id: string; status: string }[];
      try { rows = JSON.parse(await file.text()).results; if (!Array.isArray(rows)) throw 0; }
      catch { throw new Error("That isn't a results.json file from the auto-apply tool."); }
      for (const r of rows) if (r.status === "submitted" && queued.some((j) => j.id === r.id)) await api.update(r.id, { status: "applied" });
    }, "Results loaded. Submitted roles are now in Applied.");
    input.value = "";
  };

  return (
    <>
      <p><button className="go" onClick={download} disabled={!ready.length}>Download queue.json</button></p>
      <label>Load results.json after a run<input type="file" accept=".json,application/json" onChange={load} /></label>
    </>
  );
}
