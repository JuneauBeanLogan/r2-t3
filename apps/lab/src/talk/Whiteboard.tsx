import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { PROFILES } from "../bots.ts";
import { layOut, type Arrow, type Spot } from "./boardLayout.ts";
import { namesOf, titleOf, type Board, type Job } from "./whiteboard.ts";
import "./whiteboard.css";

const count = (amount: number, one: string) => `${amount} ${one}${amount === 1 ? "" : "s"}`;

function summary(board: Board): string {
  if (board.kind === "aside") return "Just a message";
  if (board.jobs.length === 0) return "No steps yet";
  const active = board.jobs.filter((job) => job.on);
  if (active.length === 0) return "Every step is off";
  const steps = active.length === board.jobs.length ? count(active.length, "step") : `${active.length} of ${count(board.jobs.length, "step")}`;
  return `${steps}, ${count(new Set(active.flatMap((job) => job.bots)).size, "bot")}`;
}

/** What the board says before there is anything to draw. */
function opening(board: Board): { title: string; hint: string } {
  if (board.kind === "call") {
    return {
      title: board.called.length === 1 ? `${namesOf(board.called)} is listening` : `${namesOf(board.called)} are listening`,
      hint: "Say what you need and it gets drawn here.",
    };
  }
  return {
    title: board.said,
    hint: board.kind === "aside" ? "No steps in this one. Send it and I’ll answer." : "Say what needs doing and it gets drawn here.",
  };
}

export function Whiteboard({
  board,
  collapsed,
  onCollapse,
  onDismiss,
  onToggle,
  onPass,
  reviewing,
  onFire,
}: {
  board: Board;
  collapsed: boolean;
  onCollapse: () => void;
  onDismiss: () => void;
  onToggle: (key: string) => void;
  onPass: (job: Job) => void;
  reviewing: boolean;
  onFire?: () => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = canvas.current!;
    const update = () => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Keep the newest step in view while someone is still talking.
  const drawing = width > 0 ? layOut(board, width) : null;
  const latest = !collapsed ? drawing?.jobs.at(-1) : undefined;
  const y = latest?.y;
  const end = latest && latest.y + latest.height;
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element || y === undefined || end === undefined) return;
    // Keep the current owner reachable as the keyboard rises, without following every keystroke.
    const reveal = () => {
      const height = element.clientHeight;
      if (height && (y < element.scrollTop || end > element.scrollTop + height)) {
        element.scrollTop = Math.max(0, (y + end - height) / 2);
      }
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(element);
    return () => observer.disconnect();
  }, [y, end]);

  const ready = board.jobs.some((job) => job.on);

  return (
    <section className="board" aria-label="Whiteboard" data-collapsed={collapsed}>
      <header>
        <div className="board-title">
          <h2>Draft · Simulator</h2>
          <p role="status">{summary(board)}</p>
        </div>
        <button type="button" className="solid fire" disabled={!ready || !onFire} onClick={onFire}>
          Assign
        </button>
        <button
          type="button"
          className="icon-button"
          aria-expanded={!collapsed}
          aria-controls="whiteboard-canvas"
          aria-label={collapsed ? "Expand whiteboard" : "Collapse whiteboard"}
          onClick={onCollapse}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d={collapsed ? "m5 8 5 5 5-5" : "m5 12 5-5 5 5"} />
          </svg>
        </button>
        <button type="button" className="icon-button" aria-label="Put the whiteboard away" onClick={onDismiss}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
          </svg>
        </button>
      </header>
      <div className="canvas" id="whiteboard-canvas" ref={canvas} hidden={collapsed}>
        {drawing ? (
          <div className="sheet" data-shape={drawing.shape} style={{ height: drawing.height }}>
            <svg className="arrows" width={width} height={drawing.height} aria-hidden="true" focusable="false">
              {drawing.arrows.map((arrow) => (
                <ArrowLine key={arrow.id} arrow={arrow} />
              ))}
            </svg>
            {drawing.waiting ? (
              <div className="node waiting" style={place(drawing.waiting)}>
                <span className="node-text">{opening(board).title}</span>
                <span className="node-kind">{opening(board).hint}</span>
              </div>
            ) : null}
            {drawing.goal ? (
              <EndNode disabled={reviewing} className="goal" label="Goal" text={board.goal} on={board.goalOn} spot={drawing.goal} onToggle={() => onToggle("goal")} />
            ) : null}
            {board.jobs.map((job, index) => (
              <button
                key={`job-${index}`}
                type="button"
                className="node job"
                disabled={reviewing}
                aria-pressed={job.on}
                aria-label={`Step ${index + 1}: ${[titleOf(job), job.note].filter(Boolean).join(". ")}`}
                title={[titleOf(job), job.note].filter(Boolean).join(". ")}
                style={place(drawing.jobs[index]!)}
                onClick={() => onToggle(job.key)}
              >
                <span className="node-text">
                  {job.verb ? <b>{job.verb} </b> : null}
                  {job.rest}
                  {job.note ? <i> {job.note}</i> : null}
                </span>
              </button>
            ))}
            {board.jobs.map((job, index) => (
              <button
                key={`owner-${index}`}
                type="button"
                className="node owner"
                disabled={reviewing}
                data-bot={job.bots.length === 1 ? job.bots[0] : undefined}
                data-off={!job.on}
                aria-label={`${namesOf(job.bots)} on step ${index + 1}. Change bot`}
                title={reviewing ? "Review the new assignment first" : "Tap to change bot"}
                style={place(drawing.owners[index]!)}
                onClick={() => onPass(job)}
              >
                {job.bots.map((bot) => (
                  <BotFigure key={bot} bot={bot} />
                ))}
                {job.bots.length === 1 ? PROFILES[job.bots[0]!].name : null}
              </button>
            ))}
            {drawing.outcome ? (
              <EndNode
                disabled={reviewing}
                className="outcome-node"
                label="Outcome"
                text={board.outcome}
                on={board.outcomeOn}
                spot={drawing.outcome}
                onToggle={() => onToggle("outcome")}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      {!collapsed && !reviewing && board.kind === "plan" ? <p className="board-hint">Tap a step to skip it, or a bot to swap it.</p> : null}
    </section>
  );
}

function place(spot: Spot): CSSProperties {
  return { left: spot.x, top: spot.y, width: spot.width, height: spot.height };
}

function EndNode({
  disabled,
  className,
  label,
  text,
  on,
  spot,
  onToggle,
}: {
  disabled: boolean;
  className: string;
  label: string;
  text: string;
  on: boolean;
  spot: Spot;
  onToggle: () => void;
}): ReactNode {
  return (
    <button
      type="button"
      className={`node ${className}`}
      disabled={disabled}
      aria-pressed={on}
      aria-label={`${label}: ${text}`}
      title={text}
      style={place(spot)}
      onClick={onToggle}
    >
      <span className="node-kind">{label}</span>
      <span className="node-text">{text}</span>
    </button>
  );
}

function ArrowLine({ arrow }: { arrow: Arrow }) {
  const { x, y, angle } = arrow.tip;
  return (
    <g className="arrow" data-kind={arrow.kind} data-on={arrow.on}>
      {/* A length of 1 lets a solid line draw itself in, whatever size it is. */}
      <path className="line" d={arrow.path} pathLength={arrow.kind === "flow" && arrow.on ? 1 : undefined} />
      <path className="tip" d="m-5.5-4.5 5.5 4.5-5.5 4.5" transform={`translate(${x} ${y}) rotate(${angle})`} />
    </g>
  );
}
