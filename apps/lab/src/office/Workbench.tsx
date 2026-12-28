import { action, lead, PROJECTS, type Model, type Project, type Run, type Step } from "./projects.ts";
import type { Show } from "./useProject.ts";
import type { Plan } from "./plan.ts";
import { BotFigure } from "../BotFigure.tsx";
import { Blueprint, Sketch, ToolInUse } from "./Props.tsx";
import { FilmStill, Popcorn } from "./Film.tsx";
import { PROFILES, type BotId } from "../bots.ts";
import { useId, useState, type CSSProperties } from "react";
import "./workbench.css";

function Rocket({ step }: { step: Step }) {
  return (
    <g className="model rocket">
      {step === 4 && (
        <g className="rocket-flame">
          <ellipse cy="11" rx="17" ry="28" fill="var(--r2-glow)" />
          <path d="M-6 0Q-10 14 0 32Q10 14 6 0" fill="#fe823c" />
          <path d="M-4 0L0 23 4 0" fill="#fff89c" />
        </g>
      )}
      <path d="M-6-8h12l2 9h-16z" fill="#41445e" stroke="#1c2037" strokeWidth="1.5" />
      {step > 0 && <path className={step === 1 ? "new-piece" : ""} d="M-8-26Q-23-19-19 0l11-7h16l11 7Q23-19 8-26" fill="#ef6247" stroke="#932d3a" strokeWidth="1.5" />}
      <path d="M-9-6Q-17-34 0-54Q17-34 9-6Z" fill="#fff5d7" stroke="#55506b" strokeWidth="2" />
      <path d="M0-53Q17-34 9-7H1Q8-37 0-53" fill="#89bad0" />
      <path d="M-9-38Q-6-47 0-54Q6-47 9-38Z" fill="#fa574f" stroke="#c84140" />
      {step >= 2 && (
        <g className={step === 2 ? "new-piece" : ""}>
          <circle cy="-26" r="7.3" stroke="#e3a357" strokeWidth="2.5" fill="#184260" />
          <path d="M-4-26q1-5 6-4" stroke="#a0f6f2" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        </g>
      )}
      {step >= 3 && <path className="pilot-light" d="M-8-12H8" stroke="#26efe6" strokeWidth="3" />}
    </g>
  );
}

function Garden({ step }: { step: Step }) {
  return (
    <g className="model garden">
      <path d="M-27-9h54l-5 13h-44z" fill="#a8503b" />
      <rect x="-29" y="-12" width="58" height="6" rx="3" fill="#f69862" />
      {[-1,0,1].map((i) => (
        <g key={i} transform={`translate(${i*16} -12) scale(${step === 0 ? .18 : .44 + step * .16})`}>
          <path d="M0 0Q-4-12 0-25" stroke="#29614c" strokeWidth="3" />
          <path d="M0-6Q-14-3-13-16Q0-16 0-6" fill="#69d18e" />
          <path d="M0-14Q3-27 12-23Q12-12 0-14" fill="#368764" />
          {step === 4 && (
            <g className="bloom" style={{ animationDelay: `${.16 + (i + 1) * .24}s` }}>
              <g transform={`translate(0 ${-28 + i*4})`}>
                {Array.from({length:7}, (_, n) => (
                  <ellipse key={n} transform={`rotate(${n*360/7})`} cy="-6" rx="3.4" ry="6" fill={i === 0 ? "#ffcb4e" : "#ff8198"} />
                ))}
                <circle r="4.8" fill="#7d3c32" />
              </g>
            </g>
          )}
        </g>
      ))}
      {step === 3 && [0,1,2,3,4].map((i) => (
        <circle className="raindrop" key={i} cx={i * 10 - 20} cy="-53" r="2.3" fill="#9cdeff" style={{ animationDelay: `${-.32 * i}s` }} />
      ))}
    </g>
  );
}

function Postcard({ step }: { step: Step }) {
  return (
    <g className="model print">
      <path d="M-22 3l18-51H4L22 3" stroke="#794330" strokeWidth="5" strokeLinecap="round" fill="none" />
      <rect x="-34" y="-42" width="68" height="40" rx="3" fill={step === 0 ? "#ffefc0" : "#153358"} stroke="#fff7ed" strokeWidth="4" />
      {step >= 1 && <path className={step === 1 ? "new-piece" : ""} d="M-32-4V-14L-18-26-4-12 8-23 22-11 32-18V-4z" fill="#5b8abe" />}
      {step >= 2 && <path className={step === 2 ? "new-piece" : ""} d="M-25-20l7-6 8 8-7-3-3 2M2-17l6-6 8 7-7-3-2 1" fill="#fff6da" />}
      {step >= 3 && <path className={step === 3 ? "new-piece" : ""} d="M-24-32h4m-2-2v4M3-32h3m-1.5-1.5v3M23-24h4m-2-2v4" stroke="#ffedb6" strokeWidth="1.6" />}
      {step === 4 && <path className="draw-sky" d="M-31-27q24 7 21-2t17-2 23-4" fill="none" stroke="#69f7d8" strokeWidth="4" />}
    </g>
  );
}

function Note({ step }: { step: Step }) {
  if (step < 3) return (
    <g transform="translate(-19 -37) rotate(-8)">
      <rect width="38" height="42" rx="3" fill="#fff9db" stroke="#ad7853" strokeWidth="2" />
      {Array.from({length: 1 + step * 2}, (_, i) => (
        <path key={i} className="scribble" style={{ animationDelay: `${(i%2)*.42}s` }} d={`M6 ${7+6*i}h${i%2?24:16}`} stroke="#477fb2" strokeWidth="2" strokeLinecap="round" />
      ))}
      {step === 0 && <path className="writing" d="M29 26l16-23 5 4-17 23-7 4z" fill="#ffc649" stroke="#855c46" strokeWidth="1.4" />}
    </g>
  );
  return (
    <g className="model note">
      <path d="M-30-19 31-41-4 1-10-13Z" fill="#fffcea" stroke="#5081a9" strokeWidth="1.6" />
      <path d="M-10-13 31-41-1-11-4 1Z" fill="#74a7d4" />
      <path d="M-1-11 31-41 14-2Z" fill="#e1f4ff" stroke="#5081a9" strokeWidth="1.6" />
    </g>
  );
}

function FlightEffects({ model, x, y }: { model: Model; x: number; y: number }) {
  if (model === "garden") return (
    <g className="butterfly">
      <path fill="#faaa32" stroke="#7c3438" strokeWidth=".9" className="wings"
        d="M0 0Q-13-12-10-2Q-9 2-6 2Q-9 9 0 4Q9 9 6 2Q9 2 10-2Q13-12 0 0" />
      <path d="M0-1v6" stroke="#502f41" strokeWidth="2" strokeLinecap="round" />
      <path d="M0 0l-2-4m2 4 2-4" stroke="#502f41" />
    </g>
  );
  if (model !== "rocket" && model !== "note") return null;
  return (
    <>
      {model === "rocket" && (
        <>
          <ellipse className="blast" rx="100" ry="55" fill="var(--r2-glow)" />
          {[-1, 1].map((side) => (
            <g key={side} transform={`scale(${side} 1)`}>
              {[0,1,2].map((i) => (
                <ellipse className="puff" key={i} fill={i === 1 ? "#ffd891" : "#fff0d2"} rx={7 + 3*i} ry={5 + 2*i}
                  style={{ animationDelay: `${.54 + i*.19}s` }} />
              ))}
            </g>
          ))}
        </>
      )}
      <g transform={`translate(${x} ${y})`}>
        <g className="wish">
          <circle r="30" fill="var(--r2-glow)" />
          <path d="M0-18 3-4 18 0 3 3 0 18-3 3-18 0-3-4Z" fill="#ffffda" />
        </g>
      </g>
    </>
  );
}

export function Workbench({ plan, run }: { plan: Plan; run: Run }) {
  const { x, y, depth } = plan.table;
  const scale = plan.id === "wide" ? 1.78 : 1;
  const base = y - 27 * plan.furniture - depth * .34;
  // Fly to the actual window, even when the viewer rotates mid-flight.
  const windowX = (plan.windows.x + plan.windows.width * (run.project === "rocket" ? .72 : .32) - x) / scale;
  const windowY = (plan.windows.y + plan.windows.height * .23 - base) / scale;
  return (
    <g transform={`translate(${x} ${base}) scale(${scale})`}>
      <ellipse cx="0" cy="0" rx="54" ry="21" fill="var(--r2-glow)" />
      <ellipse cx="0" cy="0" rx="26" ry="6" fill="#7b4340" opacity=".35" />
      <g className="miniature" data-step={run.step} style={{
        "--flight-x": windowX + "px", "--flight-y": windowY + "px",
      } as CSSProperties}>
        {run.step === 4 && <FlightEffects model={run.project} x={windowX} y={windowY} />}
        {run.step === 0 && run.project !== "note" ? <Blueprint model={run.project} /> :
          run.project === "rocket" ? <Rocket step={run.step} /> : run.project === "garden" ? <Garden step={run.step} />
          : run.project === "film" ? run.step === 4 ? <Popcorn /> : <FilmStill step={run.step} />
          : run.project === "print" ? <Postcard step={run.step} /> : <Note step={run.step} />}
        <ToolInUse run={run} />
        {run.step === 4 && run.project !== "film" && Array.from({length:14}, (_,i) => (
          <g key={i} transform={`rotate(${i*360/14} 0 -16)`}>
            <path d="M0-29l2 4-2 5-2-5z" className="spark" fill={["#ffdd79","#fffdf7","#91ffe3","#ffa275"][i%4]} style={{ animationDelay: `${.1 + i%4 * .09}s` }} />
          </g>
        ))}
      </g>
    </g>
  );
}

export function FinishedModel({ model }: { model: Model }) {
  switch (model) {
    case "rocket": return <Rocket step={3} />;
    case "garden": return <Garden step={4} />;
    case "print": return <Postcard step={4} />;
    case "note": return <Note step={3} />;
    case "film": return <FilmStill />;
  }
}

// Yesterday's builds stay on the window sill so a new one can take the stage.
export function Keepsakes({ plan, items, scale, open }: {
  plan: Plan; items: Model[]; scale: number; open: () => void;
}) {
  const size = Math.min(.68, 2 / items.length);
  const spacing = Math.min(43, 135 / items.length);
  const wide = plan.id === "wide";
  const width = Math.max(44, Math.min(174, plan.width * scale * (wide ? .14 : .29)));
  return (
    <button type="button" className="view-shelf" aria-haspopup="dialog" aria-label="View keepsakes"
      onClick={open} style={{
        top: Math.max(3, plan.wall * scale * .1),
        left: plan.width * scale * (wide ? .466 : .5),
        width, height: Math.max(44, width * .47),
      }}>
      <svg className="keepsakes" viewBox="-80 -58 160 72" aria-hidden="true">
        <path d="M-72-5H72L77 2V8H-77V2Z" fill="#8c4937" />
        <path d="M-72-5H72L77 2H-77Z" fill="#ffce8d" />
        {items.map((item, index) => (
          <g key={item} data-keepsake={item} transform={`translate(${(index - (items.length - 1) / 2) * spacing} -2) scale(${size})`}>
            <ellipse rx="29" ry="6" fill="#713742" opacity=".32" />
            <FinishedModel model={item} />
          </g>
        ))}
        <path d="M-69 0l3-9 3 9 10 3-10 3-3 9-3-9-10-3Z" fill="#ffe790" stroke="#6a402c" />
      </svg>
    </button>
  );
}

export function Playback({ show, run, onPick }: {
  show: Show; run: Run; onPick: (id: BotId) => void;
}) {
  const actor = lead(run);
  const waiting = show.waitingFor;
  const resume = waiting ? "Resume " + PROFILES[waiting].name : null;
  return (
    <div className="run-controls">
      <BotFigure bot={actor} />
      <div className="run-caption" role="status">
        <strong>
          {run.paused ? "Paused" : run.step === 4 ? "Finale" : PROFILES[actor].name}
          <small className={show.pending ? "secondary-step" : undefined}> · {run.step + 1} / 5</small>
          {show.pending ? " · " + show.pending + " queued" : ""}
        </strong>
        <span className="run-title">{resume ?? action(run)}</span>
        <StepStrip run={run} show={show} />
      </div>
      <button className="icon-button" aria-label={resume ? resume + " in details" : run.paused ? "Resume scene" : "Pause scene"}
        onClick={waiting ? () => onPick(waiting) : show.toggle} type="button">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d={run.paused ? "M6 3v14l10-7z" : "M7 4v12M13 4v12"} /></svg>
      </button>
      <button className="icon-button" aria-label={show.pending ? "Next scene" : "End scene"} onClick={show.stop} type="button">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d={show.pending ? "M5 4v12l8-6zM16 4v12" : "m5 5 10 10m0-10L5 15"} /></svg>
      </button>
    </div>
  );
}

export function Launch({ show, project, choose, onWrite }: {
  show: Show; project: Project; choose: (project: Project) => void; onWrite: () => void;
}) {
  const beam = useId();
  const hint = useId();
  return (
    <>
      <label className="pick-project">
        <select aria-label="Choose a sample prompt" value={project} onChange={(e) => {
          if (e.target.value === "write") onWrite();
          else choose(e.target.value as Project);
        }}>
          {Object.entries(PROJECTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          <option value="write">Write my own…</option>
        </select>
        <b className="compact-prompt" aria-hidden="true">{show.available ? shortTitles[project] : "Resume a bot"}</b>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" fill="none" strokeWidth="1.7" /></svg>
      </label>
      <span id={hint} className="visually-hidden">{show.available ? PROJECTS[project] : "Resume a bot first"}</span>
      <button className="start-scene" aria-label="Run" aria-describedby={hint} disabled={!show.available}
        onClick={() => show.start(project)} type="button">
        <svg key={project} className="proposal" viewBox="-40 -40 80 65" aria-hidden="true">
          <defs>
            <linearGradient id={beam} x2="0" y2="1">
              <stop stopColor="#0f6d8a" stopOpacity="0" />
              <stop offset=".45" stopColor="#113651" stopOpacity=".8" />
              <stop offset="1" stopColor="#053352" />
            </linearGradient>
          </defs>
          <ellipse rx="30" ry="7" cy="13" fill="#162e48" stroke="#65d9e9" strokeWidth="1.5" />
          <ellipse rx="21" ry="4" cy="13" fill="#4ce1d4" stroke="#aafff9" />
          <path d="M-18 12 -35-35H35L18 12Z" fill={`url(#${beam})`} />
          <ellipse rx="22" ry="4" cy="13" fill="#98fff3" opacity=".5" />
          <g transform="translate(0 -13)"><Sketch model={project} /></g>
        </svg>
        <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true" fill="currentColor">
          <circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" />
          <path d="M17 14q0-2 2-1l13 8q2 1 0 2l-13 8q-2 1-2-1Z" />
        </svg>
        {show.available ? "Run" : "Paused"}
      </button>
    </>
  );
}

const shortTitles: Record<Project, string> = {
  rocket: "Tiny rocket",
  garden: "Tiny garden",
  print: "Northern lights",
  film: "Short film",
};

function StepStrip({ run, show }: { run: Run; show: Show }) {
  // Two prompts can play the same step back to back. Restart the fill for
  // a new set of orders without resetting it when the next prompt is queued.
  const [scene, setScene] = useState({ orders: run.orders, index: 0 });
  if (scene.orders !== run.orders) setScene({ orders: run.orders, index: scene.index + 1 });
  return (
    <span className="step-strip" aria-hidden="true" key={`${scene.index}-${run.step}-${show.elapsed}`}
      style={{
        "--step-duration": show.duration + "ms",
        "--step-offset": -show.elapsed + "ms",
        "--step-state": show.frozen || run.paused ? "paused" : "running",
      } as CSSProperties}>
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} data-lit={i <= run.step} data-filling={i === run.step || undefined} />
      ))}
    </span>
  );
}
