import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { LabState } from "@r2-t3/shared";
import type { Bot, Mood } from "../bots.ts";
import type { Link } from "../connection.ts";
import type { ThreadActor } from "../office/cast.ts";
import { gigabytes, hudModel, NONE, since, uptime, type Card, type HudModel, type Source } from "./model.ts";
import { useHost } from "./useHost.ts";
import "./hud.css";

export function useHud({ state, link }: { state: LabState; link: Link }, active: boolean,
  { bots, cast }: { bots?: Bot[]; cast?: ThreadActor[] }): HudModel {
  const host = useHost(active);
  return useMemo(() => hudModel(state, link, { host, bots, cast }), [state, link, host, bots, cast]);
}

/** One clock per surface, and only while it can be seen. The room never re-renders for it. */
function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

const many = (count: number, one: string, more = one + "s") => count === 1 ? one : more;

export function SourceBadge({ source }: { source: Source }) {
  return <span className="hud-source" data-source={source}>{source}</span>;
}

function Missing() {
  return <span className="hud-missing"><span aria-hidden="true">{NONE}</span> <SourceBadge source="NOT REPORTED" /></span>;
}

// Each state has its own shape as well as its own color.
const MARKS: Record<Mood, ReactNode> = {
  working: <circle cx="6" cy="6" r="4.6" fill="currentColor" />,
  waiting: <path d="M6 .6 11.4 6 6 11.4.6 6Z" fill="currentColor" />,
  blocked: <path d="M1 1h10v10H1Zm2.4 1.2L2.2 3.4 4.8 6 2.2 8.6l1.2 1.2L6 7.2l2.6 2.6 1.2-1.2L7.2 6l2.6-2.6-1.2-1.2L6 4.8Z" fill="currentColor" />,
  paused: <path d="M2 1h3v10H2ZM7 1h3v10H7Z" fill="currentColor" />,
  idle: <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" />,
  away: <path d="M1.5 6h9" stroke="currentColor" strokeWidth="1.8" />,
};

function Mark({ state }: { state: Mood }) {
  return <svg className="hud-mark" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">{MARKS[state]}</svg>;
}

function Meter({ value }: { value: number }) {
  return <span className="hud-meter" aria-hidden="true"><i style={{ width: `${value}%` }} /></span>;
}

/** A section that nothing reports folds to its heading and a dash. */
function Head({ children, source, note }: { children: ReactNode; source?: Source; note?: string }) {
  return (
    <div className="hud-head" data-missing={source === "NOT REPORTED" || undefined}>
      <h3>{children}</h3>
      {source === "NOT REPORTED" ? <Missing /> : source && <SourceBadge source={source} />}
      {note && <small>{note}</small>}
    </div>
  );
}

const ALERTS_SHOWN = 3;

function Alerts({ model }: { model: HudModel }) {
  const { alerts, count, tone, feed } = model;
  const urgent = alerts.filter((alert) => !alert.notice);
  const notices = alerts.filter((alert) => alert.notice);
  const more = urgent.length - ALERTS_SHOWN;
  return (
    <section className="hud-alerts" data-tone={tone}>
      <strong className="hud-hero" data-wide={count > 9 || undefined}>{count}</strong>
      <div>
        <Head source={feed}>{many(count, "Alert")}</Head>
        {urgent.length ? (
          <ul>
            {urgent.slice(0, ALERTS_SHOWN).map((alert, index) => <li key={index} dir="auto">{alert.text}</li>)}
            {more > 0 && <li>and {more} more</li>}
          </ul>
        ) : <p>Nothing needs you right now</p>}
        {notices.length > 0 && (
          <ul className="hud-notices">
            {notices.map((alert, index) => <li key={index} dir="auto"><b>Notice:</b> {alert.text}</li>)}
          </ul>
        )}
      </div>
    </section>
  );
}

/** The newest card in one line, high enough that a new one is not missed. It jumps to the wall when there is one. */
function BoardLine({ model, wallId, scroller }: { model: HudModel; wallId?: string; scroller: RefObject<HTMLDivElement | null> }) {
  const { source, value: board } = model.board;
  const words = (
    <span className="hud-latest">
      <b>Board:</b>{" "}
      {!board ? <Missing /> : <>
        {board.latest ? `${board.latest.stage}, ${board.latest.owner}` : "no updates yet"}{" "}<SourceBadge source={source} />
      </>}
    </span>
  );
  if (!wallId) return <p className="hud-boardline">{words}</p>;
  return (
    <a className="hud-boardline" href={"#" + wallId} onClick={(event) => {
      // The address bar names the view, so this jump leaves it alone.
      event.preventDefault();
      const pane = scroller.current!;
      const wall = document.getElementById(wallId)!;
      wall.focus({ preventScroll: true });
      pane.scrollTop += wall.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    }}>
      {words}
      <span className="hud-jump">Board Wall <span aria-hidden="true">↓</span></span>
    </a>
  );
}

function Crew({ model, now }: { model: HudModel; now: number }) {
  const { crew, kind, tally, total, feed } = model;
  const threads = kind === "threads";
  return (
    <section>
      <Head source={feed} note="Since last update">{threads ? "Threads" : "Crew"}</Head>
      {threads && (
        <dl className="hud-tally">
          {([["Working", "working"], ["Waiting", "waiting"], ["Blocked", "blocked"], ["Paused", "paused"], ["Idle", "idle"]] as const)
            .map(([label, state]) => (
              <div key={state} data-state={state} data-zero={!tally[state] || undefined}><dt>{label}</dt><dd>{tally[state]}</dd></div>
            ))}
        </dl>
      )}
      {crew.length ? (
        <ol className="hud-crew">
          {crew.map((row) => (
            <li key={row.id} data-state={row.state}>
              <Mark state={row.state} />
              <strong dir="auto">{row.name}</strong>
              <span className="hud-age">{since(row.updatedAt, now)}</span>
              <span className="hud-doing"><span className="hud-status">{row.status}</span>{" "}<bdi>{row.task || "No task on record"}</bdi></span>
              <span className="hud-model">{row.model || NONE}</span>
            </li>
          ))}
        </ol>
      ) : <p>No threads yet</p>}
      {total > crew.length && <p className="hud-note">{crew.length} of {total} shown, requests first</p>}
    </section>
  );
}

function Approvals({ model, now }: { model: HudModel; now: number }) {
  const { depth, oldestAt, next } = model.approvals;
  return (
    <section data-state={depth ? "waiting" : undefined}>
      <Head source={model.feed}>Approvals</Head>
      <p className="hud-figure"><strong>{depth}</strong> pending</p>
      {next ? <>
        <p>Oldest has waited <b>{since(oldestAt, now)}</b></p>
        <p className="hud-note" dir="auto">{next.who}: {next.title}</p>
      </> : <p>The queue is clear</p>}
    </section>
  );
}

const card = ({ stage, owner, hop }: Card) => `${stage}, ${owner}, hop ${hop}/3`;

function Decision({ model }: { model: HudModel }) {
  const { source, value: board } = model.board;
  return (
    <section data-state={board?.reviewPending ? "waiting" : undefined}>
      <Head source={source}>Board</Head>
      {board && <>
        <p className="hud-figure"><strong>{board.reviewPending}</strong> {many(board.reviewPending, "review")} pending</p>
        <p>Last decision: {board.decision ? card(board.decision)
          : board.cards > board.seen ? `none in the last ${board.seen} cards` : "none yet"}</p>
        {board.latest && !(board.decision && board.latest.stage === board.decision.stage) &&
          <p className="hud-note">Latest card: {card(board.latest)}</p>}
      </>}
    </section>
  );
}

function Fleet({ model }: { model: HudModel }) {
  const { source, value: fleet } = model.fleet;
  if (!fleet) return <section className="hud-machines"><Head source={source}>Fleet machines</Head></section>;
  return (
    <section className="hud-machines">
      <Head source={source} note="Simulated, not measured">Fleet machines</Head>
      <table className="hud-fleet">
        <thead><tr><th scope="col">Machine</th><th scope="col">Load</th><th scope="col">CPU free</th><th scope="col">Temp</th></tr></thead>
        <tbody>
          {fleet.map((machine) => (
            <tr key={machine.name}>
              <th scope="row">{machine.name}<small>{machine.worktrees.length} {many(machine.worktrees.length, "worktree")}{machine.worktrees.length > 0 && ": " + machine.worktrees.join(", ")}</small></th>
              <td>{machine.load === null ? NONE : <><b>{machine.load}%</b><Meter value={machine.load} /></>}</td>
              <td>{machine.headroom === null ? NONE : machine.headroom + "%"}</td>
              <td>{machine.thermalC === null ? NONE : machine.thermalC + "°C"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function QuotaLevels({ model }: { model: HudModel }) {
  const { source, value: quotas } = model.quotas;
  return (
    <section className="hud-levels">
      <Head source={source} note={quotas ? "Used or left is not specified" : undefined}>Quotas</Head>
      {quotas && (
        <table className="hud-quotas">
          <thead><tr><th scope="col">Family</th>{quotas.machines.map((name) => <th scope="col" key={name}>{name}</th>)}</tr></thead>
          <tbody>
            {quotas.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {row.levels.map((value, index) => (
                  <td key={index}>{value === null ? NONE : <><Meter value={value} />{value}%</>}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="hud-line">Reset times <Missing /></p>
    </section>
  );
}

function Memory({ total, free }: { total: number; free: number | null }) {
  if (free === null) return <div><dt>Memory used</dt><dd><Missing /></dd></div>;
  const used = total - free;
  return <div><dt>Memory used</dt><dd>{gigabytes(used)} of {gigabytes(total)} GB</dd><Meter value={used / total * 100} /></div>;
}

function ServingHost({ model, now }: { model: HudModel; now: number }) {
  const { source, value: host } = model.host;
  return (
    <section className="hud-host">
      <Head source={source} note={host ? `Sampled ${since(new Date(host.receivedAt).toISOString(), now)} ago` : undefined}>Serving host</Head>
      {host && <>
        <p className="hud-figure">
          <strong>{host.load ? host.load[0].toFixed(2) : NONE}</strong>{" "}
          <span>{host.load ? "load, 1 min" : "load not reported"}<small dir="auto">{host.label}, {host.cpus} {many(host.cpus, "CPU")}</small></span>
        </p>
        <dl>
          {host.load && <div><dt>5 and 15 min</dt><dd>{host.load[1].toFixed(2)} / {host.load[2].toFixed(2)}</dd></div>}
          <Memory {...host.memory} />
          <div><dt>Uptime</dt><dd>{uptime(host.uptimeSeconds)}</dd></div>
        </dl>
      </>}
      <p className="hud-line">Other machines, measured <Missing /></p>
    </section>
  );
}

function Absent({ model }: { model: HudModel }) {
  return (
    <section className="hud-absent">
      <p className="hud-line">{model.absent.join(" · ")} <Missing /></p>
    </section>
  );
}

/** The whole instrument. The rail and the phone sheet show the same readings in the same order. */
export function Datapad({ model, active, onClose, children, titleId }: {
  model: HudModel; active: boolean; onClose?: () => void; children?: ReactNode; titleId?: string;
}) {
  const now = useNow(active);
  const scroller = useRef<HTMLDivElement>(null);
  const id = useId();
  const wallId = children ? id : undefined;
  return (
    <div className="hud-pad" data-stale={model.feed === "STALE" || undefined}>
      <header className="hud-title">
        <h2 id={titleId}>Datapad</h2>
        <SourceBadge source={model.feed} />
        <small>Last update {since(model.updatedAt, now)} ago</small>
        {onClose && (
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        )}
      </header>
      {/* A rail with nothing to press still has to scroll from the keyboard. */}
      <div className="hud-scroll" role="group" aria-label="Datapad readings" tabIndex={0} ref={scroller}>
        <Alerts model={model} />
        <BoardLine model={model} wallId={wallId} scroller={scroller} />
        <Crew model={model} now={now} />
        <div className="hud-pair">
          <Approvals model={model} now={now} />
          <Decision model={model} />
        </div>
        <Fleet model={model} />
        <QuotaLevels model={model} />
        <ServingHost model={model} now={now} />
        <Absent model={model} />
        {wallId && <div className="hud-wall" id={wallId} tabIndex={-1}>{children}</div>}
        <footer className="hud-stamp"><span>Built in Alaska · 64.8°N</span><span>J Logan K · @JuneauBeanLogan</span></footer>
      </div>
    </div>
  );
}

function Cell({ value, label, state }: { value: string | number; label: string; state?: string }) {
  return <span className="hud-cell" data-state={value ? state : undefined}><strong>{value}</strong><small>{label}</small></span>;
}

/** The ambient layer. A thin rail over a wide room, or a strip that opens the datapad on a phone. */
export function Glance({ model, active, wide, children }: {
  model: HudModel; active: boolean; wide: boolean; children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { tally, count, tone, feed, host, kind } = model;
  const monitor = kind === "threads";
  useEffect(() => { if (!active || wide) setOpen(false); }, [active, wide]);
  const counts = <>
    <SourceBadge source={feed} />
    <Cell value={tally.working} label="Working" state="working" />
    <Cell value={tally.waiting} label={monitor ? "Waiting" : "Needs OK"} state="waiting" />
  </>;
  if (wide) return (
    <div className="hud-glance" data-wide role="group" aria-label="Office at a glance">
      {counts}
      <Cell value={tally.blocked} label="Blocked" state="blocked" />
      <Cell value={tally.paused} label="Paused" />
      <Cell value={count} label={many(count, "Alert")} state={tone} />
      {host.value?.load && <>
        <SourceBadge source={host.source} />
        <Cell value={host.value.load[0].toFixed(2)} label={`${host.value.label} · 1 min load`} />
      </>}
    </div>
  );
  const waiting = monitor ? "waiting" : many(tally.waiting, "needs your OK", "need your OK");
  const summary = `${feed}. ${tally.working} working, ${tally.waiting} ${waiting}, ${count} ${many(count, "alert")}`;
  return <>
    <button type="button" className="hud-glance" aria-haspopup="dialog" aria-expanded={open}
      aria-label={`Open datapad. ${summary}`}
      // Safari does not focus a tapped button, and the sheet returns focus to whatever held it.
      onClick={(event) => { event.currentTarget.focus(); setOpen(true); }}>
      {counts}
      <Cell value={count} label={many(count, "Alert")} state={tone} />
      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="m5 8 5 5 5-5" /></svg>
    </button>
    {open && active && <Sheet model={model} onClose={() => setOpen(false)}>{children}</Sheet>}
  </>;
}

function Sheet({ model, onClose, children }: { model: HudModel; onClose: () => void; children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog className="hud-sheet" aria-labelledby={titleId} ref={dialog} onCancel={onClose}
      onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
      <Datapad model={model} active titleId={titleId} onClose={onClose}>{children}</Datapad>
    </dialog>
  );
}
