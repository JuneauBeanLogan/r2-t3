import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { OfficeFigure } from "./OfficeFigure.tsx";
import type { Bot, BotId } from "../bots.ts";
import type { Lab } from "../useLab.ts";
import { useMedia } from "../useMedia.ts";
import { Inspector } from "./Inspector.tsx";
import { castThreads, type ThreadActor } from "./cast.ts";
import { selectedModel } from "./model.ts";
import { portraitPlan, WIDE, type Plan } from "./plan.ts";
import { Room } from "./Room.tsx";
import { Stage, type Place } from "./stage.ts";
import { RunControls } from "./Workbench.tsx";
import { Carry } from "./Props.tsx";
import { Lighting, lightSources } from "./Lodge.tsx";
import { lead, line } from "./projects.ts";
import { KeepsakeViewer } from "./KeepsakeViewer.tsx";
import { equipmentPosition, Toolbox, ToolShelf } from "./Toolbox.tsx";
import { slotFor } from "./stack.ts";
import type { PersonalStack } from "./useStack.ts";
import type { Show } from "./useProject.ts";
import "./office.css";
import "./lodge.css";

interface Fit { plan: Plan; scale: number }

function fit(width: number, height: number): Fit {
  const plan = width > height * 1.18 && width >= 350 ? WIDE : portraitPlan(height * 390 / Math.max(width, 1));
  const scale = Math.min(width / plan.width, Math.max(plan.id === "wide" ? .29 : .6, height / plan.height), 1.65);
  return { plan, scale };
}

interface Position {
  place: Place;
  room: { width: number; height: number };
  figureHeight: number;
}

export function Office({ lab, show, stack, active, open, onPick, onNudge, onTalkAbout, onWrite }: {
  lab: Lab;
  stack: PersonalStack;
  show?: Show;
  active: boolean;
  open: BotId | null;
  onPick: (bot: BotId | null) => void;
  onWrite: () => void;
  onNudge: (bot: BotId, text: string) => Promise<void>;
  onTalkAbout: (bot: BotId) => void;
}) {
  const selected = lab.bots.find((bot) => bot.id === open);
  const close = useCallback(() => onPick(null), [onPick]);

  return (
    <div className="office">
      <Floor
        bots={lab.bots}
        show={show}
        stack={stack}
        frozen={!active || show?.frozen || lab.link === "reconnecting"}
        selected={open}
        onOpen={onPick}
        inspect={active && selected ? (position) => (
          <Inspector
            {...position}
            key={selected.id}
            bot={selected}
            disconnected={lab.link === "reconnecting"}
            onClose={close}
            onNudge={(text) => onNudge(selected.id, text)}
            onPause={(paused) => lab.setPaused(selected.id, paused)}
            onTalkAbout={() => onTalkAbout(selected.id)}
          />
        ) : undefined}
      />
      <div className="studio-dock">
        <Roster bots={lab.bots} open={open} onPick={onPick} />
        {show && <RunControls show={show} onWrite={onWrite} onPick={onPick} />}
      </div>
      {active && stack.slot !== null && <Toolbox stack={stack} show={show} />}
    </div>
  );
}

// The live scene receives observations only. Its inspection panel has no
// route to the simulator's controls, project scripts or conversation.
export function ThreadOffice({ lab, stack, active, follow, onRelease, onThreads, sample }: {
  lab: Pick<Lab, "state" | "link">;
  stack: PersonalStack;
  active: boolean;
  follow: string | null;
  onRelease: () => void;
  onThreads: () => void;
  sample?: boolean;
}) {
  const previous = useRef<ThreadActor[]>([]);
  const cast = useMemo(() => castThreads(lab.state, previous.current, follow), [lab.state, follow]);
  useLayoutEffect(() => { previous.current = cast; }, [cast]);
  const [open, setOpen] = useState<string | null>(null);
  const selected = cast.find(({ agent }) => agent.id === open);
  const watching = cast.find(({ agent }) => agent.id === follow);
  useLayoutEffect(() => {
    if (open && (!active || !selected)) setOpen(null);
    if (follow && !watching) onRelease();
  }, [active, open, selected, follow, watching, onRelease]);
  const stale = !sample && (lab.link !== "live" || lab.state.mode !== "t3-live");
  const pick = (id: BotId) => setOpen(cast.find(({ bot }) => bot.id === id)?.agent.id ?? null);
  const bots = useMemo(() => cast.map(({ bot }) => bot), [cast]);
  const total = lab.state.agents.filter((agent) => agent.kind === "t3-thread").length;
  return (
    <div className="office" data-monitor>
      <Floor bots={bots} stack={stack} selected={selected?.bot.id ?? null} onOpen={pick} monitor
        following={watching?.bot.id} frozen={stale || !active} />
      <div className="studio-dock">
        {bots.length > 0 && <Roster bots={bots} open={selected?.bot.id ?? null} onPick={pick} cast={cast} />}
        {watching ? (
          <div className="room-report watching" data-stale={stale}>
            <div role="status">
              <strong dir="auto">{watching.bot.name}</strong>
              <span>{stale ? "Updates interrupted. Last known status" : sample ? "Sample · Read only" : "Watching"} · {watching.bot.label}</span>
            </div>
            <button type="button" onClick={onRelease}>{sample ? "Back to studio" : "Unpin"}</button>
          </div>
        ) : (
          <div className="room-report">
            <span role="status">{stale ? "Updates interrupted. Showing the last snapshot."
              : total ? `Showing ${bots.length} of ${total}. Requests come first.` : "No threads yet. Start one in T3 Code."}</span>
            <button type="button" onClick={onThreads}>Threads <span aria-hidden="true">→</span></button>
          </div>
        )}
      </div>
      {active && selected && <ThreadDetail key={selected.agent.id} actor={selected} stale={stale} sample={sample} onClose={() => setOpen(null)} />}
      {active && stack.slot !== null && <Toolbox stack={stack} />}
    </div>
  );
}

function ThreadDetail({ actor, stale, onClose, sample }: {
  actor: ThreadActor; stale: boolean; onClose: () => void; sample?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog className="thread-detail" aria-labelledby="thread-name" ref={dialog} onCancel={onClose}
      onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
      <article>
        <OfficeFigure id={actor.bot.id} look={actor.bot.threadLook} />
        <div>
          <small>{[actor.bot.role, selectedModel(actor.agent), stale ? "Last known status" : "Read only"].filter(Boolean).join(" · ")}</small>
          <h2 id="thread-name" dir="auto">{actor.bot.name}</h2>
          <strong>{actor.bot.label}</strong>
          <p>{sample ? "This is a sample. No T3 account is connected."
            : stale ? "Updates interrupted. Check T3 Code for current status." : "Review and respond in T3 Code."}</p>
          <time dateTime={actor.agent.updatedAt}>{new Date(actor.agent.updatedAt).toLocaleString()}</time>
        </div>
        <button type="button" onClick={onClose} aria-label="Close">×</button>
      </article>
    </dialog>
  );
}

function Roster({ bots, open, onPick, cast }: {
  bots: Bot[]; open: BotId | null; onPick: (id: BotId) => void; cast?: ThreadActor[];
}) {
  return (
    <div className="roster" role="group" aria-label="Bots">
      {bots.map((bot, index) => (
        <button key={bot.id} type="button" data-bot={bot.id} data-pick={bot.id} aria-haspopup="dialog"
          aria-label={bot.name} aria-expanded={open === bot.id} onClick={() => onPick(bot.id)}>
          <OfficeFigure id={bot.id} look={bot.threadLook} asleep={bot.mood === "paused" || bot.mood === "away"} />
          <span>
            <bdi>{bot.name.replace(/^(?:Thread|Workflow) ([a-f\d]{6})$/i, "$1")}</bdi>
            {cast?.[index] && <small>{selectedModel(cast[index].agent)}</small>}
          </span>
        </button>
      ))}
    </div>
  );
}

// Local huddles are one short conversation. No dialogue is synthesized
// for a T3 thread, including the read-only sample.
function useDialogue(bots: Bot[], enabled: boolean, still: boolean) {
  const working = enabled ? bots.filter((bot) => bot.mood === "working") : [];
  const group = working.filter((bot) => bot.task === "Huddling");
  const [turn, setTurn] = useState(0);
  const meeting = group.length > 1;
  useEffect(() => {
    setTurn(0);
    if (!enabled || still) return;
    const timer = window.setInterval(() => setTurn((n) => n + 1), meeting ? 2500 : 4800);
    return () => window.clearInterval(timer);
  }, [meeting, still, enabled]);
  const speakers = meeting ? group : working;
  return { speaker: speakers.length ? speakers[turn % speakers.length] : undefined, meeting };
}

function Floor({ bots, stack, selected, onOpen, inspect, show, monitor, following, frozen }: {
  bots: Bot[];
  stack: PersonalStack;
  selected: BotId | null;
  onOpen: (id: BotId) => void;
  inspect?: (position: Position) => ReactNode;
  show?: Show;
  monitor?: boolean;
  following?: BotId;
  frozen?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const lightId = useId();
  const [view, setView] = useState<Fit | null>(null);
  const [stage] = useState(() => new Stage(WIDE));
  const [daylight, setDaylight] = useState(false);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [viewing, setViewing] = useState(false);
  const run = show?.run;
  const shelf = show?.shelf;
  const paused = frozen || run?.paused || viewing || stack.slot !== null;
  const ambient = !monitor && !run;
  const { speaker, meeting } = useDialogue(bots, !!show && ambient, reduced || paused);
  const plan = view?.plan ?? WIDE;
  const scale = view?.scale ?? 0;
  const slot = slotFor(stack.pins, run);
  const lit = run && (run.step === 3 || run.step === 4) ? slot : -1;
  const equipment = useMemo(() => equipmentPosition(slot, plan, scale), [slot, plan, scale]);
  const operator = run?.project === "film" && run.step === 3 ? equipment?.operator : undefined;
  useLayoutEffect(() => {
    if (run || frozen) setViewing(false);
  }, [run, frozen]);

  useLayoutEffect(() => {
    const element = host.current!;
    let lastWidth = 0;
    let lastHeight = 0;
    const update = () => {
      const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(element);
      const width = element.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
      const height = element.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
      if (width <= 0 || height <= 0 || (width === lastWidth && height === lastHeight)) return;
      lastWidth = width;
      lastHeight = height;
      setView(fit(width, height));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  useLayoutEffect(() => stage.setReduced(reduced), [stage, reduced]);
  const errands = ambient && !meeting;
  useLayoutEffect(() => stage.setAmbient(errands), [stage, errands]);
  useLayoutEffect(() => stage.setBots(bots, operator), [stage, bots, operator]);
  useLayoutEffect(() => stage.hold(selected), [stage, selected]);
  const owner = run ? lead(run) : meeting ? speaker?.id : undefined;
  const featured = owner ?? speaker?.id;
  const bubbleText = (bot: Bot) => {
    if (owner !== bot.id) return bot.label;
    if (run) return line(run, bot);
    return !reduced && speaker?.speech || "Team huddle";
  };
  const labels = bots.map((bot) => bot.id + bot.threadLook + bubbleText(bot)).join("|") + featured;
  useLayoutEffect(() => {
    if (view) stage.layout(view.plan, view.scale);
    stage.measure();
  }, [stage, view, labels, frozen, stack.pins]);

  useEffect(() => {
    if (reduced || paused) return;
    stage.start();
    return () => stage.stop();
  }, [stage, reduced, paused]);

  useEffect(() => {
    let current = true;
    void document.fonts.ready.then(() => current && stage.measure());
    return () => { current = false; };
  }, [stage]);

  const room = { width: plan.width * scale, height: plan.height * scale };
  return (
    <div className="floor" ref={host}>
      <div className="room" data-plan={plan.id} data-sun={daylight} data-paused={paused || undefined}
        data-project={run?.project} data-step={run?.step} style={{ ...room, ...lightSources(lightId) }}>
        <Room plan={plan} daylight={daylight} run={run ?? null} shelf={shelf} projector={equipment?.lens} equipped={stack.pins.some(Boolean)} />
        <Lighting id={lightId} />
        <ToolShelf stack={stack} plan={plan} scale={scale} lit={lit} />
        {show && !run && !!shelf?.length && (
          <button type="button" className="view-shelf" aria-haspopup="dialog" aria-label="View keepsakes"
            onClick={() => setViewing(true)} style={{
              top: (plan.table.y - plan.table.depth * .57 - 27 * plan.furniture) * scale,
              left: plan.table.x * scale,
              width: plan.table.width * scale * .74,
              height: plan.table.depth * scale,
              zIndex: Math.round(plan.table.y) + 1,
            }}>
            <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="10" cy="10" r="9" fill="#64333a" stroke="#ffda85" />
              <path d="M10 3 12 8 17 10 12 12 10 17 8 12 3 10 8 8Z" fill="#ffda85" />
            </svg>
          </button>
        )}
        <button className="sky-toggle" type="button" aria-label={daylight ? "Switch to northern lights" : "Switch to daylight"}
          onClick={() => setDaylight((day) => !day)}>
          <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" aria-hidden="true">
            {daylight ? <path d="M19 15.5A8 8 0 0 1 8.5 5 8 8 0 1 0 19 15.5Z" />
              : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>}
          </svg>
        </button>
        {bots.map((bot, index) => (
          <button
            key={bot.id}
            type="button"
            className="walker"
            ref={(element) => stage.attach(bot.id, "figure", element)}
            data-bot={bot.id}
            data-pick={bot.id}
            data-mood={bot.mood}
            data-model={bot.threadLook}
            data-lead={owner === bot.id || following === bot.id || undefined}
            data-following={following === bot.id || undefined}
            data-crew={run?.crew.includes(bot.id) || undefined}
            aria-label={`${bot.name}: ${bot.label}`}
            aria-haspopup="dialog"
            aria-expanded={selected === bot.id}
            onClick={() => onOpen(bot.id)}
            style={{
              "--figure-width": `${48 * plan.figure * scale}px`,
              "--figure-height": `${60 * plan.figure * scale}px`,
              "--offbeat": `${index * -1.3}s`,
            } as React.CSSProperties}
          >
            <OfficeFigure id={bot.id} look={bot.threadLook} asleep={bot.mood === "paused" || bot.mood === "away" || bot.mood === "idle"} />
            {run && owner === bot.id && <Carry run={run} />}
            <span className="gesture" aria-hidden="true" />
          </button>
        ))}
        <div className="bubbles" aria-hidden="true">
          {bots.map((bot) => (
            <span key={bot.id} className="bubble" data-bot={bot.id} data-mood={bot.mood} data-following={following === bot.id || undefined}
              data-featured={featured ? featured === bot.id : undefined} data-aside={!!speaker && !meeting || undefined}
              ref={(element) => stage.attach(bot.id, "bubble", element)}>
              {bubbleText(bot)}
            </span>
          ))}
        </div>
        {selected && view && inspect?.({ place: stage.whereIs(selected), room, figureHeight: 60 * plan.figure * scale })}
      </div>
      {show && !run && viewing && !!shelf?.length && (
        <KeepsakeViewer items={shelf} daylight={daylight} available={show.available}
          onClose={() => setViewing(false)} onReplay={(model) => { setViewing(false); show.replay(model); }} />
      )}
    </div>
  );
}
