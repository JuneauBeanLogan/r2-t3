import { BoardWall, WallSection } from "./BoardWall.tsx";
import { Datapad, Glance, useHud } from "../hud/Hud.tsx";
import { officeFamily } from "@r2-t3/shared";
import { findAgent } from "../bots.ts";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Cinema, Reel } from "../cinema/Cinema.tsx";
import { OfficeFigure } from "./OfficeFigure.tsx";
import type { Bot, BotId } from "../bots.ts";
import type { Lab } from "../useLab.ts";
import { useMedia } from "../useMedia.ts";
import { Inspector } from "./Inspector.tsx";
import { ViewMark } from "../navigation/Lens.tsx";
import { WRITERS } from "../flow/brief.ts";
import { attentionCount, ThreadTrail } from "./Live.tsx";
import { castThreads, type ThreadActor } from "./cast.ts";
import { selectedModel } from "./model.ts";
import { portraitPlan, WIDE, type Plan } from "./plan.ts";
import { Projection } from "./Projection.tsx";
import { Radio } from "./Radio.tsx";
import { Room } from "./Room.tsx";
import { Stage, type Place } from "./stage.ts";
import { Keepsakes, Launch } from "./Workbench.tsx";
import { Carry } from "./Props.tsx";
import { Lighting, lightSources } from "./Lodge.tsx";
import { lead, line, type Project } from "./projects.ts";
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

export function Office({ lab, show, stack, active, open, onPick, onNudge, onTalkAbout, onTalk, onWrite }: {
  lab: Lab;
  stack: PersonalStack;
  show?: Show;
  active: boolean;
  open: BotId | null;
  onPick: (bot: BotId | null) => void;
  onTalk: () => void;
  onWrite: () => void;
  onNudge: (bot: BotId, text: string) => Promise<void>;
  onTalkAbout: (bot: BotId) => void;
}) {
  const wide = useMedia("(min-width: 1100px) and (min-height: 640px)");
  const [visitor, setVisitor] = useState<BotId>();
  const count = lab.state.board?.projects.length;
  useEffect(() => {
    if (!wide || !active || !count) return;
    setVisitor("grokbot");
    const review = window.setTimeout(() => setVisitor("claude"), 2400);
    const finish = window.setTimeout(() => setVisitor(undefined), 5000);
    return () => { clearTimeout(review); clearTimeout(finish); setVisitor(undefined); };
  }, [count, wide, active]);
  const bots = useMemo(() => lab.bots.map((bot): Bot => ({
    ...bot, family: officeFamily(findAgent(lab.state, bot.id)?.modelFamily),
    ...(visitor === bot.id && !show?.run && bot.mood === "working" && { zone: "board" as const }),
  })), [lab.bots, lab.state, visitor, show?.run]);
  const selected = lab.bots.find((bot) => bot.id === open);
  const close = useCallback(() => onPick(null), [onPick]);
  const hud = useHud(lab, active, lab);
  const [project, choose] = useState<Project>("rocket");
  const launch = show && !show.run && !stack.director.watching && !stack.director.ticket && (
    <Launch show={show} project={project} choose={choose} onWrite={onWrite} />
  );

  return (
    <div className="office" data-local={!!show || undefined}>
      <Glance model={hud} active={active} wide={wide}><WallSection state={lab.state} link={lab.link} /></Glance>
      <Floor
        bots={bots}
        show={show}
        stack={stack}
        frozen={!active || show?.frozen || lab.link === "reconnecting"}
        selected={open}
        onOpen={onPick}
        onTalk={onTalk}
        active={active}
        launch={launch}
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
      {wide && <BoardWall hud={hud} active={active} state={lab.state} link={lab.link}
        visiting={!!visitor || bots.some(b => b.zone === "board")} />}
      {active && stack.slot !== null && <Toolbox stack={stack} show={show} />}
    </div>
  );
}

// The live scene receives observations only. Its inspection panel has no
// route to the simulator's controls, project scripts or conversation.
export function ThreadOffice({ lab, stack, active, follow, onRelease, onThreads, onActivity, sample }: {
  lab: Pick<Lab, "state" | "link">;
  stack: PersonalStack;
  active: boolean;
  follow: string | null;
  onRelease: () => void;
  onThreads: () => void;
  onActivity?: () => void;
  sample?: boolean;
}) {
  const wide = useMedia("(min-width: 1100px) and (min-height: 640px)");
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
  const attention = onActivity && !stale ? attentionCount(lab.state) : 0;
  // The datapad beside this also counts hosts, history and the journal.
  const alerts = attention + (attention === 1 ? " thread alert" : " thread alerts");
  const hud = useHud(lab, active, { cast });
  return (
    <div className="office" data-monitor>
      <Glance model={hud} active={active} wide={wide}>
        {!sample && <WallSection state={lab.state} link={lab.link} />}
      </Glance>
      <Floor bots={bots} active={active} stack={stack} selected={selected?.bot.id ?? null} onOpen={pick} cast={cast}
        following={watching?.bot.id} frozen={stale || !active} />
      {wide && (sample ? <aside className="board-wall" aria-label="Datapad"><Datapad model={hud} active={active} /></aside>
        : <BoardWall hud={hud} active={active} state={lab.state} link={lab.link} visiting={bots.some(b => b.zone === "board")} />)}
      <div className="studio-dock">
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
        {attention > 0 && (
          <button className="office-link" data-attention type="button" onClick={onActivity} aria-label={`${alerts}. Open Activity`}>
            <ViewMark view="activity" />{alerts}
          </button>
        )}
      </div>
      {active && selected && <ThreadDetail key={selected.agent.id} actor={selected} state={lab.state}
        stale={stale} sample={sample} onClose={() => setOpen(null)} />}
      {active && stack.slot !== null && <Toolbox stack={stack} />}
    </div>
  );
}

function ThreadDetail({ actor, state, stale, onClose, sample }: {
  actor: ThreadActor; state: Lab["state"]; stale: boolean; onClose: () => void; sample?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog className="inspector thread-detail" data-sheet data-bot={actor.bot.id} data-mood={stale ? "away" : actor.bot.mood}
      aria-labelledby="thread-name" ref={dialog} onCancel={onClose}
      onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
      <article className="inspector-body">
        <header>
          <div className="inspect-avatar" aria-hidden="true">
            <svg viewBox="0 0 88 30" fill="none" stroke="currentColor">
              <ellipse cx="44" cy="15" rx="40" ry="12" strokeDasharray="1 4" opacity=".65" />
              <ellipse cx="44" cy="15" rx="32" ry="9" opacity=".72" />
              <ellipse cx="44" cy="15" rx="22" ry="6" fill="currentColor" opacity=".24" />
              <circle cx="15" cy="19" r="2" fill="currentColor" />
            </svg>
            <OfficeFigure id={actor.bot.id} look={actor.bot.threadLook} />
          </div>
          <div>
            <small>{[actor.bot.role, selectedModel(actor.agent), stale ? "Last known status" : "Read only"].filter(Boolean).join(" · ")}</small>
            <h2 id="thread-name" dir="auto">{actor.bot.name}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <ThreadTrail state={state} agent={actor.agent} status={actor.bot.label} />
        <p>{sample ? "This is a sample. No T3 account is connected."
          : stale ? "Updates interrupted. Check T3 Code for current status." : "Review and respond in T3 Code."}</p>
      </article>
    </dialog>
  );
}

// Each desk is a stationary way to reach its owner, even during a walk or a huddle.
function Roster({ plan, scale, bots, open, onPick, cast }: Fit & {
  bots: Bot[]; open: BotId | null; onPick: (id: BotId) => void; cast?: ThreadActor[];
}) {
  return (
    <div className="roster" role="group" aria-label="Bots">
      {bots.map((bot, index) => {
        const { x, y } = plan.desks[bot.id];
        const size = plan.furniture * scale;
        return <button key={bot.id} type="button" data-bot={bot.id} data-pick={bot.id} aria-haspopup="dialog"
          style={{
            left: x * scale, top: Math.min(y * scale - size * 6, plan.height * scale - 22),
            width: Math.max(74, 118 * size), zIndex: Math.round(y) + 1,
            paddingTop: Math.max(0, 53 * size - 20), height: 44 + Math.max(0, 53 * size - 20),
            transform: `translate(-50%,calc(-100% + 22px))`,
          }}
          aria-label={bot.name} aria-expanded={open === bot.id} onClick={() => onPick(bot.id)}>
          <bdi>{bot.name.replace(/^(?:Thread|Workflow) ([a-f\d]{6})$/i, "$1")}</bdi>
          {cast?.[index] && <small>{selectedModel(cast[index].agent)}</small>}
        </button>;
      })}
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

function Floor({ bots, stack, selected, onOpen, onTalk, active, launch, inspect, show, cast, following, frozen }: {
  bots: Bot[];
  stack: PersonalStack;
  selected: BotId | null;
  onOpen: (id: BotId) => void;
  onTalk?: () => void;
  active?: boolean;
  launch?: ReactNode;
  inspect?: (position: Position) => ReactNode;
  show?: Show;
  cast?: ThreadActor[];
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
  const { director } = stack;
  const screening = active && director.watching ? director.screen : null;
  const run = screening ? undefined : show?.run;
  const shelf = show?.shelf;
  const paused = screening ? !!cast && !!frozen : frozen || run?.paused || viewing || stack.slot !== null;
  // Only the local simulator can cast an existing bot as a projectionist.
  const ticket = show && !run && !viewing ? director.ticket : null;
  const writer = director.pending && director.pending !== "render" && director.pending !== "draw" ? director.pending : null;
  const drawing = !!screening && writer && !director.note;
  const desired = screening?.writer ?? writer;
  const preferred = !desired || desired === "qwen" ? "muse" : "claude";
  const operatorId = show && screening ? bots.find(bot => bot.id === preferred && bot.mood === "working")?.id ??
    bots.find(bot => bot.mood === "working")?.id : undefined;
  const [studying, inspectFrames] = useState(false);
  const sketching = drawing && screening?.kind === "studio" && !reduced;
  useEffect(() => {
    if (!operatorId || !sketching) return inspectFrames(false);
    // Only use spare writing time. The camera note takes precedence over
    // the trip to the table, even if it arrives halfway through the walk.
    let timer: number | undefined;
    const cancel = stage.onArrival(operatorId, "board", () => {
      timer = window.setTimeout(() => inspectFrames(true), 1800);
    });
    return () => { window.clearTimeout(timer); cancel(); };
  }, [operatorId, sketching, stage]);
  const atTable = !!(studying && sketching);
  const helper = operatorId ?? (ticket && writer && !director.screen ? preferred : null);
  const staged = useMemo(() => !helper ? bots : bots.map((bot): Bot => {
    if (bot.mood !== "working") return bot;
    if (bot.id === helper) return { ...bot, zone: !operatorId || atTable ? "table" : drawing ? "board" : "nook" };
    return operatorId ? { ...bot, zone: "desk" } : bot;
  }), [bots, helper, operatorId, drawing, atTable]);
  const ambient = !cast && !run && !ticket && !screening;
  const { speaker, meeting } = useDialogue(bots, !!show && ambient, reduced || paused);
  const plan = view?.plan ?? WIDE;
  const scale = view?.scale ?? 0;
  // Leave the obstacle in place for the walking paths and replace only its artwork.
  const hasRadio = !!onTalk;
  const inRoom = !!show && plan.id === "tall";
  const scenery = useMemo(() => hasRadio ? {
    ...plan, plants: inRoom ? [] : plan.plants.filter((_, i) => i !== (plan.id === "tall" ? 0 : 1)),
  } : plan, [plan, hasRadio, inRoom]);
  const flow = stack.pins.indexOf("flow");
  const slot = screening ? flow < 0 ? 2 : flow : ticket ? flow : slotFor(stack.pins, run);
  const lit = screening ? (drawing ? -1 : slot) : run && (run.step === 3 || run.step === 4) ? slot : -1;
  const equipment = useMemo(() => equipmentPosition(slot, plan, scale), [slot, plan, scale]);
  const operator = operatorId || (run?.project === "film" && run.step === 3) ? equipment?.operator : undefined;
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

  useLayoutEffect(() => {
    const floor = host.current!;
    const app = floor.closest<HTMLElement>(".app");
    const seat = floor.querySelector<HTMLElement>(".compass-seat");
    if (!active || !inRoom || !app || !seat) return;
    // Keep a single accessible compass outside the inert view panels. Its
    // physical mount in the office also reserves the space for label layout.
    const align = () => {
      const at = seat.getBoundingClientRect();
      const frame = app.getBoundingClientRect();
      if (!at.width) return;
      app.style.setProperty("--seat-x", frame.right - at.right + "px");
      app.style.setProperty("--seat-y", frame.bottom - at.bottom + "px");
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(floor);
    observer.observe(app);
    return () => {
      observer.disconnect();
      app.style.removeProperty("--seat-x");
      app.style.removeProperty("--seat-y");
    };
  }, [view, inRoom, active]);

  useLayoutEffect(() => stage.setReduced(reduced), [stage, reduced]);
  const errands = ambient && !meeting;
  useLayoutEffect(() => stage.setAmbient(errands), [stage, errands]);
  useLayoutEffect(() => stage.setBots(staged, operator, atTable ? operatorId : undefined),
    [stage, staged, operator, atTable, operatorId]);
  useLayoutEffect(() => stage.hold(selected), [stage, selected]);
  const owner = run ? lead(run) : meeting ? speaker?.id : undefined;
  const featured = helper ?? owner ?? speaker?.id;
  // Keep the table clear when a draft arrives, including when there is no host.
  const quiet = !!ticket || !!featured;
  const bubbleText = (bot: Bot) => {
    if (bot.id === operatorId) return atTable ? "Checking the frames" : drawing && writer ? "Writing with " + WRITERS[writer] : "To the projector!";
    if (writer && bot.id === helper && bot.mood === "working") {
      return ticket === "framing" ? "Framing the shot" : "Writing with " + WRITERS[writer];
    }
    if (owner !== bot.id) return bot.label;
    if (run) return line(run, bot);
    return !reduced && speaker?.speech || "Team huddle";
  };
  const labels = bots.map((bot) => bot.id + bot.threadLook + bubbleText(bot)).join("|") + featured;
  useLayoutEffect(() => {
    if (view) stage.layout(view.plan, view.scale);
    stage.measure();
  }, [stage, view, labels, frozen, stack.pins, ticket, inRoom, shelf, run?.project]);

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
        data-screening={screening ? "true" : undefined} data-project={run?.project} data-step={run?.step} style={{ ...room, ...lightSources(lightId) }}>
        <Room plan={scenery} daylight={daylight} clear={!!launch} run={run ?? null} projector={equipment?.lens} equipped={stack.pins.some(Boolean)} />
        <Lighting id={lightId} />
        {view && ticket && <Projection {...view} source={equipment?.lens} state={ticket} resume={stack.resume} />}
        {view && launch && (
          <div className="launch" style={{
            left: plan.table.x * scale, top: (plan.table.y - 27 * plan.furniture - plan.table.depth / 2) * scale,
            width: Math.max(142, Math.min(268, plan.table.width * scale)),
          }}>
            {launch}
          </div>
        )}
        {view && inRoom && <span className="compass-seat" aria-hidden="true" style={{
          top: (plan.table.y - 12) * scale, right: Math.max(8, 40 * scale - 32),
        }} />}
        {view && onTalk && <Radio {...view} call={onTalk} />}
        {view && bots.length > 0 && <Roster {...view} bots={bots} open={selected} onPick={onOpen} cast={cast} />}
        <ToolShelf stack={screening && flow < 0 ? { ...stack, pins: [stack.pins[0], stack.pins[1], "flow"] } : stack} plan={plan} scale={scale} lit={lit} />
        {show && !screening && !run && !!shelf?.length && (
          <Keepsakes items={shelf} plan={plan} scale={scale} open={() => setViewing(true)} />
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
            data-family={bot.family}
            data-projectionist={operatorId === bot.id || undefined}
            data-lead={helper === bot.id && bot.mood === "working" || owner === bot.id || following === bot.id || undefined}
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
            <span className="family-pin" aria-hidden="true" />
            {operatorId === bot.id && !drawing && <Reel />}
            {run && owner === bot.id && <Carry run={run} />}
            <span className="gesture" aria-hidden="true" />
          </button>
        ))}
        <div className="bubbles" aria-hidden="true">
          {bots.map((bot) => (
            <span key={bot.id} className="bubble" data-bot={bot.id} data-mood={bot.mood} data-following={following === bot.id || undefined}
              data-featured={quiet ? featured === bot.id : undefined} data-aside={!!speaker && !meeting || undefined}
              ref={(element) => stage.attach(bot.id, "bubble", element)}>
              {bubbleText(bot)}
            </span>
          ))}
        </div>
        {screening && view && equipment && (
          <Cinema stack={stack} stage={stage} screen={screening} operator={operatorId}
            writing={!!drawing} atTable={atTable} equipment={equipment} table={plan.table} scale={scale} reduced={reduced} />
        )}
        {selected && view && inspect?.({ place: stage.whereIs(selected), room, figureHeight: 60 * plan.figure * scale })}
      </div>
      {show && !run && viewing && !!shelf?.length && (
        <KeepsakeViewer items={shelf} daylight={daylight} available={show.available}
          onClose={() => setViewing(false)} onReplay={(model) => { setViewing(false); show.replay(model); }} />
      )}
    </div>
  );
}
