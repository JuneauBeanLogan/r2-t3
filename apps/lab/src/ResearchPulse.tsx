import { useRef, useState } from "react";
import { safePulse, type LabState, type ResearchAction, type ResearchDigest } from "@r2-t3/shared";
import type { Link } from "./useLab.ts";
import { readDigests, updateDigest } from "./api.ts";
import { localLab } from "./localLab.ts";
import "./research.css";

export function ResearchPulse({ state, link }: { state: LabState; link: Link }) {
  const { total, unread, pitched } = safePulse(state.researchPulse);
  if (state.mode !== "simulator") return <section className="pulse-counts" aria-label="Research Pulse">
    <strong>Research Pulse</strong> · {total} digests · {unread} unread · {pitched} pitched
  </section>;
  return <Inbox key={link} link={link} unread={unread} />;
}

function Inbox({ link, unread }: { link: Link; unread: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<ResearchDigest[]>([]);
  const [index, select] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const item = items[index];

  async function refresh(action?: Exclude<ResearchAction, "add">) {
    if (busy || link === "reconnecting") return;
    setBusy(true);
    setFailed(false);
    try {
      if (action && item) {
        if (link === "local") localLab.research(item.id, action);
        else await updateDigest(item.id, action);
      }
      setItems(link === "local" ? localLab.researchDigests() : await readDigests());
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }

  return <>
    <button type="button" className="pulse-open" aria-haspopup="dialog" disabled={busy || link === "reconnecting"}
      onClick={() => { dialog.current?.showModal(); void refresh(); }}>Research Pulse · {unread} unread</button>
    <dialog ref={dialog} className="pulse-dialog" aria-label="Research Pulse">
      <header><strong>Research Pulse</strong>
        <button type="button" onClick={() => dialog.current?.close()}>Close pulse</button>
      </header>
      {failed && <p role="alert">Could not update research. Reopen to refresh.</p>}
      {!items.length && !failed && <p>{busy ? "Loading…" : "No digests yet."}</p>}
      {item && <>
        <select aria-label="Choose digest" disabled={busy} value={index} onChange={e => select(Number(e.target.value))}>
          {items.map((d, i) => <option key={d.id} value={i}>{i + 1}. {d.category} · {d.domain}</option>)}
        </select>
        <p>{item.domain} · {item.category}</p>
        <h3>{item.title}</h3>
        <p>{item.takeaway}</p>
        <p role="status">{item.status === "pitched" ? "Pitched to Studio Board" : "Digest · " + item.status}</p>
        {(item.status === "new" || item.status === "reviewed") && <footer>
          {item.status === "new" && <button disabled={busy} onClick={() => refresh("reviewed")}>Mark reviewed</button>}
          <button disabled={busy} onClick={() => refresh("dismissed")}>Dismiss</button>
          <button disabled={busy} onClick={() => refresh("pitch")}>Pitch to Studio Board</button>
        </footer>}
      </>}
    </dialog>
  </>;
}
