import { useEffect, useState } from "react";
import type { Job, Status } from "./api";

const MOVES: Record<Status, [Status, string][]> = {
  new: [["queued", "Queue for auto-apply"], ["applied", "Mark applied"], ["closed", "Not for me"]],
  queued: [["applied", "Mark applied"], ["new", "Remove from queue"]],
  applied: [["interview", "Got interview"], ["closed", "Close"], ["new", "Undo"]],
  interview: [["closed", "Close"], ["applied", "Undo"]],
  closed: [["new", "Move back"]],
};

interface Props {
  job: Job;
  onChange: (change: { status?: Status; note?: string }) => Promise<boolean>;
}

export function JobCard({ job, onChange }: Props) {
  const [note, setNote] = useState(job.note);
  const [editing, setEditing] = useState(false);

  // Take saved notes from the server, but never while you're typing.
  useEffect(() => { if (!editing) setNote(job.note); }, [job.note, editing]);

  const saveNote = async () => {
    if (note === job.note || (await onChange({ note }))) setEditing(false);
  };

  const gone = job.live.startsWith("Closed");
  const moves = MOVES[job.status].filter(([to]) => to !== "queued" || (job.auto && !gone));
  return (
    <article className="job">
      <div>
        <h3>{job.title}{job.fit >= 5 && <span className="best">Strong match</span>}</h3>
        <p className="company">{job.company}</p>
        <p>{job.why}</p>
        <div className="meta">{[job.exp, job.pay, job.posted, job.live].filter(Boolean).map((x) => <span key={x}>{x}</span>)}</div>
        <p className="tags">{job.skills.join(", ")}</p>
        {job.check && <p className="warn">{job.check}</p>}
        <textarea rows={1} aria-label={`Notes for ${job.company}`} placeholder="Notes: salary asked, recruiter, follow-up date"
          value={note} onFocus={() => setEditing(true)} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} />
      </div>
      <div className="actions">
        {job.url.startsWith("https://") && <a className="button go" href={job.url} target="_blank" rel="noopener noreferrer">Open and apply</a>}
        {moves.map(([to, name]) => <button key={to} onClick={() => void onChange({ status: to })}>{name}</button>)}
      </div>
    </article>
  );
}
