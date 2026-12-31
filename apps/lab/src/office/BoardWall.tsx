import { useState } from "react";
import { officeFamily, type LabState } from "@r2-t3/shared";
import { localLab } from "../localLab.ts";
import { postSimulatorGroup } from "../api.ts";
import { Datapad } from "../hud/Hud.tsx";
import type { HudModel } from "../hud/model.ts";
import type { Link } from "../useLab.ts";
import "./wall.css";

const stages = { pitch: "Pitch", squad_call: "Squad formed", critique: "Critique", receipt: "Receipt", decision: "Decision" };
const names = ["Air", "FSD", "Egghead", "Rushbox", "Slapshot", "Zamboni"];

interface WallProps { state: LabState; link: Link; visiting?: boolean }

/** The desktop rail. The datapad leads and the wall follows in its own section. */
export function BoardWall({ hud, active = true, ...wall }: WallProps & { hud?: HudModel; active?: boolean }) {
  return <aside className="board-wall" aria-label="Shared Studio Board Wall">
    {hud ? <Datapad model={hud} active={active}><WallSection {...wall} /></Datapad> : <WallSection {...wall} />}
  </aside>;
}

export function WallSection({ state, link, visiting }: WallProps) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const simulation = state.mode === "simulator";
  const board = state.board;
  const latest = board?.recent[0];
  const families = [...new Set(state.agents.map(a => officeFamily(a.modelFamily)))];
  async function form() {
    if (!simulation || pending || link === "reconnecting") return;
    setPending(true);
    setFailed(false);
    try {
      if (link === "local") localLab.formGroup();
      else await postSimulatorGroup();
    } catch { setFailed(true); }
    finally { setPending(false); }
  }
  return <section className="wall-section">
    <small>{simulation ? "SIMULATOR" : "READ ONLY"} · {board?.count ?? 0} {board?.count === 1 ? "card" : "cards"}</small>
    <h2>Shared Studio Board Wall</h2>
    <div className="wall-roster">{families.map(f => <span key={f} data-family={f}>{f}</span>)}</div>
    {!simulation && <p>{state.environments?.map((host, index) =>
      <span className="wall-host" key={index}>{names.find(n => n.toLowerCase() === host.label.toLowerCase()) ?? "Host " + (index + 1)}
        {" · "}{link === "reconnecting" ? "offline" : host.status}</span>) ?? "Single environment"}</p>}
    <div className="wall-paper" role="status" key={String(board?.count) + visiting}>
      <strong>{latest ? stages[latest.stage] : "No board updates yet"}</strong>
      {latest && <p>Owner · {latest.owner} · Hop {latest.hop}/3</p>}
      {board?.recent.slice(1).map((card, i) =>
        <p className="wall-previous" key={i}>{stages[card.stage]} · {card.owner} · {card.hop}/3</p>)}
      <p>{simulation ? "Four board laws enforced" : "Observation only"}</p>
    </div>
    {simulation && <button type="button" disabled={pending || link === "reconnecting"} onClick={form}>
      Form Cross-Model Group Project
    </button>}
    {failed && <p role="alert">Could not finish the rehearsal. Check the latest card.</p>}
    <h3>Group projects · {board?.projects.length ?? 0}</h3>
    {board?.projects.slice().reverse().map((project, i) => <article key={i}>
      <strong>Project {board.projects.length - i}</strong>
      <div data-family={project.builder}>Builder · {project.builder}</div>
      <div data-family={project.reviewer}>Independent reviewer · {project.reviewer}</div>
      <small>{project.reviewed ? "Cross-family review recorded" : "Review pending"} · {project.remaining} {project.remaining === 1 ? "hop" : "hops"} left</small>
    </article>)}
  </section>;
}
