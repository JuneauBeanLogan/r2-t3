import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { BotId } from "../bots.ts";
import { WRITERS } from "../flow/brief.ts";
import { OfficeFigure } from "../office/OfficeFigure.tsx";
import type { Point } from "../office/plan.ts";
import type { Stage } from "../office/stage.ts";
import type { PersonalStack } from "../office/useStack.ts";
import type { Screening } from "./film.ts";
import { Contact } from "./Contact.tsx";
import { aperture } from "./layout.ts";
import { Player, useFilmUrl } from "./Player.tsx";
import { FRAMES } from "./shot.ts";
import { describe } from "./story.ts";
import "./cinema.css";

export function Reel() {
  return (
    <svg className="carry-reel" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="16" fill="#76383c" stroke="#54233d" strokeWidth="2" />
      <circle cx="16.5" cy="16" r="15" fill="#ffd37b" stroke="#fff2ae" strokeWidth="1.5" />
      <g fill="#923f35">
        {[0, 72, 144, 216, 288].map(a => <circle key={a} cx="16.5" cy="7" r="3.45" transform={`rotate(${a} 16.5 16)`} />)}
        <circle cx="16.5" cy="16" r="2.3" />
      </g>
    </svg>
  );
}

interface Geometry {
  lens: Point;
  feet: Point;
  table: Point;
  top: number;
  left: number;
  width: number;
  height: number;
}

interface Props {
  stack: PersonalStack;
  screen: Screening;
  stage: Stage;
  operator?: BotId;
  writing: boolean;
  atTable: boolean;
  equipment: { lens: Point; operator: Point };
  table: Point;
  scale: number;
  reduced: boolean;
}

// A service doesn't report a percentage. Show only measured time and,
// for the workspace writer, a shortcut that needs no more requests.
function Wait({ started, finish }: { started: number; finish?: () => void }) {
  const elapsed = () => Math.floor((performance.now() - started) / 1000);
  const [seconds, update] = useState(elapsed);
  useEffect(() => {
    const timer = window.setInterval(() => update(elapsed()), 1000);
    return () => window.clearInterval(timer);
  }, [started]);
  return (
    <div className="elapsed">
      {seconds >= 3 && <time dateTime={`PT${seconds}S`}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</time>}
      {seconds >= 6 && finish && <button type="button" onClick={finish}>Finish on device</button>}
    </div>
  );
}

// The light originates at the lens, even in a rearranged or rotated room.
// The stage itself never enters fullscreen or swaps for a video application.
function Beam({ lens, frame }: { lens: Point; frame: ReturnType<typeof aperture> }) {
  const id = useId();
  const { x, y, w, h } = frame;
  const side = lens.x > x + w + 20;
  const edge = side ? `M${x + w} ${y}v${h}` : `M${x} ${y}h${w}`;
  return (
    <svg className="throw" width="100%" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1={lens.x} y1={lens.y} x2={x + w / 2} y2={y + h / 2} gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffefb2" stopOpacity=".77" />
          <stop stopColor="#fff7c3" stopOpacity=".22" offset=".28" />
          <stop stopColor="#80eedf" stopOpacity=".12" offset="1" />
        </linearGradient>
        <radialGradient id={id + "-lamp"}>
          <stop stopColor="white" /><stop offset=".18" stopColor="#fff5a6" stopOpacity=".85" />
          <stop offset="1" stopColor="#fff59c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={edge + "L" + lens.x + " " + lens.y + "Z"} fill={`url(#${id})`} />
      <circle cx={lens.x} cy={lens.y} r="36" fill={`url(#${id}-lamp)`} />
      <circle cx={lens.x} cy={lens.y} r="4" fill="white" />
      {Array.from({ length: 24 }, (_, i) => {
        const r = (.1 + (i % 7) / 8.5);
        const u = (i * 11 % 24) / 24;
        return <circle key={i} cx={lens.x + (x + w * (side ? 1 : u) - lens.x) * r}
          cy={lens.y + (y + (side ? h * u : 0) - lens.y) * r} fill="#fff0bb" r={.6 + i % 4 * .4}
          className="dust" style={{ animationDelay: -i * .051 + "s" }} />;
      })}
    </svg>
  );
}

export function Cinema({ stack, stage, operator, equipment, table, scale, screen, reduced, writing, atTable }: Props) {
  const { director, edit } = stack;
  const { pending, error, note, leave, stop, finishHere } = director;
  const { film, kind, brief, writer, frames, replay, started } = screen;
  const modal = useRef<HTMLDialogElement>(null);
  const [room, measure] = useState<Geometry>();
  const [parked, park] = useState(!!replay || reduced);
  const [arrived, arrive] = useState(!!replay || reduced);
  const src = useFilmUrl(film);
  const lit = !!film && arrived;
  const rendering = pending === "render";
  const title = kind === "gemini" ? "Gemini film" : film?.kind === "studio" ? describe(film.story) : "Studio film";
  const info = rendering ? "Gemini is filming your scene…"
    : pending === "draw" ? "Drawing your film"
    : pending && writer ? (note ? "Framing with " : "Writing with ") + WRITERS[writer]
    : "Threading the projector";

  useLayoutEffect(() => {
    const dialog = modal.current!;
    const floor = dialog.closest<HTMLElement>(".room")!;
    dialog.showModal();
    dialog.querySelector("h2")?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      floor.querySelector<HTMLButtonElement>("[data-flow]")?.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const dialog = modal.current!;
    const floor = dialog.closest<HTMLElement>(".room")!;
    const update = () => {
      const a = floor.getBoundingClientRect();
      const b = dialog.getBoundingClientRect();
      const locate = (p: Point) => ({ x: a.left - b.left + p.x * scale, y: a.top - b.top + p.y * scale });
      const style = getComputedStyle(dialog);
      const left = parseFloat(style.paddingLeft);
      const top = parseFloat(style.paddingTop);
      measure({ lens: locate(equipment.lens), feet: locate(equipment.operator), top, left,
        table: locate({ x: table.x, y: table.y - 39 }),
        width: b.width - left - parseFloat(style.paddingRight),
        height: b.height - top - parseFloat(style.paddingBottom) });
    };
    update();
    const resize = new ResizeObserver(update);
    resize.observe(dialog);
    resize.observe(floor);
    return () => resize.disconnect();
  }, [equipment, scale, table]);

  useEffect(() => {
    if (parked || writing) return;
    if (reduced) return park(true);
    if (operator) return stage.onArrival(operator, "nook", () => park(true));
    // Read-only monitors get a local guest, never a reassigned T3 thread.
    const timer = window.setTimeout(() => park(true), 2050);
    return () => window.clearTimeout(timer);
  }, [stage, operator, parked, writing, reduced]);

  useLayoutEffect(() => {
    if (!parked || arrived) return;
    const floor = modal.current!.closest(".room");
    const hand = floor?.querySelector<SVGElement>("[data-projectionist] .carry-reel, .projection-guest .carry-reel");
    const spool = floor?.querySelector("[data-flow] .film-reel");
    if (!hand?.animate || !spool || reduced) return arrive(true);
    const from = hand.getBoundingClientRect();
    const to = spool.getBoundingClientRect();
    const dx = to.left + to.width / 2 - from.left - from.width / 2;
    const dy = to.top + to.height / 2 - from.top - from.height / 2;
    const put = hand.animate([
      { transform: "none" },
      { transform: `translate(${dx * .35}px,${dy * .7}px) rotate(-60deg)` },
      { transform: `translate(${dx}px,${dy}px) scale(.55) rotate(-160deg)` },
    ], { duration: 440, easing: "ease-in-out", fill: "both" });
    put.onfinish = () => arrive(true);
    return () => put.cancel();
  }, [parked, arrived, reduced]);

  const rect = room && aperture(room.width, room.height, {
    x: room.lens.x - room.left, y: room.lens.y - room.top,
  }, brief.aspect);
  const frame = room && rect && { ...rect, x: rect.x + room.left, y: rect.y + room.top };
  const style = room && frame ? {
    "--lamp-x": room.lens.x + "px", "--lamp-y": room.lens.y + "px",
    "--film-x": frame.x + "px", "--film-y": frame.y + "px",
    "--film-w": frame.w + "px", "--film-h": frame.h + "px",
  } as CSSProperties : undefined;
  return (
    <dialog className="cinema" ref={modal} aria-label="Office cinema" data-lit={lit} data-arrived={arrived} data-reviewing={atTable || undefined}
      style={style} onCancel={event => { event.preventDefault(); leave(); }}>
      <header>
        <button type="button" onClick={leave} aria-label={pending ? "Minimize screening" : "Back to office"}>
          <svg width="14" height="18" viewBox="0 0 14 18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m10 2-7 7 7 7" />
          </svg>{pending ? "Minimize" : "Office"}
        </button>
        <h2 tabIndex={-1}>{title}</h2>
        {pending ? <button type="button" onClick={stop} aria-label="Stop waiting">Stop</button>
          : src ? <a href={src} download="R2-T3.mp4" aria-label="Save video">Save ↓</a> : <span />}
      </header>
      {room && !operator && !writing && (
        <div className="walker projection-guest" data-bot="muse" aria-hidden="true" data-walking={!arrived}
          style={{ left: room.feet.x - 24, top: room.feet.y - 60 }}>
          <OfficeFigure id="muse" />{!arrived && <Reel />}
        </div>
      )}
      {room && !lit && !error && <Contact table={room.table} take={screen}
        atTable={atTable || (kind === "studio" && !!note && !reduced)} />}
      {room && frame && lit && film ? (
        <>
          <Beam lens={room.lens} frame={frame} />
          <Player film={film} src={src} reduced={reduced} edit={edit} />
        </>
      ) : error ? (
        <div className="cut">
          <p role="alert">{error}</p>
          {finishHere && <button type="button" onClick={finishHere}>Finish on device</button>}
          <button type="button" onClick={edit}>Return to draft</button>
        </div>
      ) : (
        <div className="cut">
          <small role="status">{info}</small>
          <p dir="auto" key={note || "idea"} data-long={note.length > 78 || undefined}>{note || brief.idea}</p>
          {(pending === "draw" || (pending === "qwen" && frames > 0)) &&
            <progress aria-label="Frames drawn" value={frames} max={FRAMES} />}
          {rendering && <span>Keep this tab open. Minimize is safe. Stopping may still cost money.</span>}
          {pending && pending !== "draw" && started !== undefined && <Wait started={started} finish={finishHere} />}
        </div>
      )}
    </dialog>
  );
}
