import { lazy, Suspense, useId, useLayoutEffect, useRef, useState } from "react";
import { Equipment } from "./Equipment.tsx";
import { StackShelf, type CustomTool } from "./StackShelf.tsx";
import { LABEL_LIMIT, MACHINES, TOOLS, toolFor, toolLabel, type Machine, type Pin, type Stack, type ToolId } from "./stack.ts";
import { PROJECTS, type Project } from "./projects.ts";
import type { PersonalStack } from "./useStack.ts";
import type { Show } from "./useProject.ts";
import type { Plan } from "./plan.ts";
import "./toolbox.css";

const FlowDirector = lazy(() => import("../flow/Director.tsx").then(module => ({ default: module.FlowDirector })));

export function shelfLayout(plan: Plan, scale: number) {
  const wide = plan.id === "wide";
  const width = Math.max(132, (wide ? 319 : 179) * scale);
  const height = Math.max(44, width * .305);
  const right = wide ? Math.max(53, scale * 58) : Math.max(5, scale * 9);
  const left = plan.width * scale - width - right;
  const bottom = (plan.wall + (wide ? 44 : 28)) * scale;
  return { width, height, left, top: bottom - height };
}

export function equipmentPosition(slot: number, plan: Plan, scale: number) {
  if (slot === -1 || !scale) return undefined;
  const rail = shelfLayout(plan, scale);
  const x = rail.left + rail.width * (slot + .5) / 3;
  return {
    lens: { x: (x - rail.width * .125) / scale, y: (rail.top + rail.height * .45) / scale },
    operator: { x: x / scale, y: plan.spots.nook.grokbot.y },
  };
}

export function ToolShelf({ stack, plan, scale, lit }: { stack: PersonalStack; plan: Plan; scale: number; lit: number }) {
  const hasTools = stack.pins.some(Boolean);
  return (
    <>
      <button type="button" className="stack-switch" onClick={() => stack.open(0)}
        aria-haspopup="dialog" aria-label="My stack">
        <span>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 6 10 2l8 4-8 4zM2 10l8 4 8-4M2 14l8 4 8-4" />
          </svg>
          My stack
        </span>
      </button>
      {hasTools && (
        <div className="tool-shelf" role="group" aria-label="Office equipment"
          style={shelfLayout(plan, scale)}>
          {stack.pins.map((pin, index) => {
            const tool = toolFor(pin);
            return (
              <button type="button" key={index} data-machine={tool?.machine} data-lit={lit === index || undefined}
                data-flow={pin === "flow" || undefined} data-ticket={pin === "flow" ? stack.director.ticket ?? undefined : undefined} aria-haspopup="dialog"
                aria-label={tool?.name ?? "Add a tool to slot " + (index + 1)} onClick={() => stack.open(index, true)}>
                {tool ? <><Equipment machine={tool.machine} /><bdi>{tool.short ?? tool.name}</bdi></>
                  : <span aria-hidden="true">+</span>}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

function Personalize({ draft, update, back, place }: {
  draft: CustomTool; update: (draft: CustomTool) => void; back: () => void; place: (pin: Pin) => void;
}) {
  const clean = toolLabel(draft.name);
  return (
    <form className="custom-tool" onSubmit={(event) => {
      event.preventDefault();
      if (clean) place({ name: clean, machine: draft.machine });
    }}>
      <label>Tool name
        <input type="text" placeholder="e.g. My editor" value={draft.name} dir="auto"
          onChange={(event) => update({ ...draft, name: event.target.value })}
          autoComplete="off" maxLength={LABEL_LIMIT} required />
      </label>
      <div className="pick-equipment" role="group" aria-label="Equipment">
        <span>Equipment</span> <strong>{MACHINES[draft.machine].name}</strong>
        <div>
          {(Object.keys(MACHINES) as Machine[]).map((machine) => (
            <button type="button" key={machine} aria-label={MACHINES[machine].name} title={MACHINES[machine].name}
              aria-pressed={draft.machine === machine} onClick={() => update({ ...draft, machine })}>
              <Equipment machine={machine} />
            </button>
          ))}
        </div>
      </div>
      <div className="tool-actions">
        <button type="button" onClick={back}>Back</button>
        <button className="tool-primary" type="submit" disabled={!clean}>Place tool</button>
      </div>
    </form>
  );
}

function Library({ pin, pins, choose, customize, cancel }: {
  pin: Pin; pins: Stack; choose: (pin: Pin) => void; customize: () => void; cancel: () => void;
}) {
  return (
    <>
      <div className="tool-actions">
        <button type="button" className="tool-primary" onClick={customize}>
          <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 12v3h3L16 5l-3-3ZM10 5l3 3M10 15h6" /></svg>
          Name my own
        </button>
        {pin && <button type="button" onClick={cancel}>Cancel</button>}
      </div>
      <div className="tool-library" role="group" aria-label="Choose a tool">
        {(Object.keys(TOOLS) as ToolId[]).map((id) => {
          const tool = TOOLS[id];
          return (
            <button type="button" key={id} aria-pressed={id === pin} onClick={() => choose(id)}>
              <Equipment machine={tool.machine} />
              {tool.name}
              {id !== pin && pins.includes(id) && <small>Swap</small>}
              <svg viewBox="0 0 18 18" aria-hidden="true">
                <path d={id === pin ? "M3 9l4 4 8-8" : "M9 3v12M3 9h12"} />
              </svg>
            </button>
          );
        })}
      </div>
    </>
  );
}

export function Toolbox({ stack, show }: { stack: PersonalStack; show?: Show }) {
  if (!stack.directing) return <StackSettings stack={stack} show={show} />;
  const slot = stack.slot!;
  return <Suspense fallback={<span className="visually-hidden" role="status">Opening the projector</span>}>
    <FlowDirector director={stack.director} project={stack.project} replay={stack.replay}
      close={stack.close} settings={() => stack.open(slot)}
      play={show?.available ? () => {
        show.start("film", stack.pins[slot] === "flow" ? slot : undefined);
        stack.close();
      } : undefined} queued={!!show?.run} />
  </Suspense>;
}

type Step = "detail" | "library" | "custom";

function StackSettings({ stack, show }: { stack: PersonalStack; show?: Show }) {
  const slot = stack.slot!;
  const dialog = useRef<HTMLDialogElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const title = useId();
  const [step, setStep] = useState<Step>("detail");
  const [draft, setDraft] = useState<CustomTool>();
  const pin = stack.pins[slot] ?? null;
  const tool = toolFor(pin);
  const machine = tool && MACHINES[tool.machine];
  const view = step === "detail" && !tool ? "library" : step;
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useLayoutEffect(() => {
    const node = detail.current!;
    node.scrollTop = 0;
    // A control that opened the next step has just disappeared. Leave slot buttons focused.
    if (!dialog.current?.querySelector(".stack-slots :focus")) {
      node.querySelector<HTMLElement>("input, h3, button")?.focus({ preventScroll: true });
    }
  }, [slot, view]);

  function reset() {
    setStep("detail");
    setDraft(undefined);
  }
  function change(next: Pin) {
    stack.equip(slot, next);
    reset();
  }
  function customize() {
    setDraft(draft ?? { name: typeof pin === "object" && pin ? pin.name : "", machine: tool?.machine ?? "console" });
    setStep("custom");
  }
  function watch(project: Project) {
    if (!show?.available) return;
    show.start(project, slot);
    stack.close();
  }
  return (
    <dialog className="toolbox" ref={dialog} aria-labelledby={title} onCancel={stack.close}
      onClick={(event) => { if (event.target === dialog.current) stack.close(); }}>
      <article data-view={view}>
        <header>
          <h2 id={title}>My stack</h2>
          <button className="icon-button" type="button" onClick={stack.close} aria-label="Close my stack">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <StackShelf pins={stack.pins} slot={slot} preview={view === "custom" ? draft : undefined}
          select={(index) => { stack.open(index); reset(); }} />
        <div ref={detail} className="stack-pane">
          {view === "custom" && draft ? (
            <Personalize draft={draft} update={setDraft} back={() => setStep("library")} place={change} />
          ) : view === "library" ? (
            <Library key={slot} pins={stack.pins} pin={pin} choose={change} customize={customize} cancel={reset} />
          ) : tool && machine && (
            <>
              <div className="tool-detail">
                <div>
                  <h3 tabIndex={-1} dir="auto">{tool.name}</h3>
                  <span>{machine.name}</span>
                </div>
                {tool.href && (
                  <a href={tool.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
                    aria-label={`Open ${tool.name} in a new tab`}>Open
                    <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 15 15 3M5 3h10v10" /></svg>
                  </a>
                )}
              </div>
              {pin === "flow" ? (
                <button type="button" className="tool-play" onClick={() => stack.open(slot, true)}>
                  <span>Shape a video prompt<small>{stack.director.ticket || stack.director.draft.result ? "Return to your draft" : "Open the director"}</small></span>
                </button>
              ) : show && (
                <button type="button" className="tool-play" onClick={() => watch(machine.scene)} disabled={!show.available}>
                  <span>{PROJECTS[machine.scene]}<small>{show.available ? (show.run ? "Queue local scene" : "Play local scene") : "Resume a bot first"}</small></span>
                </button>
              )}
              <div className="tool-actions">
                <button type="button" className="tool-primary" onClick={() => setStep("library")}>
                  <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 6h13l-4-4M16 12H3l4 4" /></svg>
                  Change tool
                </button>
                <button type="button" onClick={() => change(null)}>Remove</button>
              </div>
            </>
          )}
        </div>
        <p role="status">{stack.temporary ? "Storage is unavailable. Changes last until reload."
          : "Your shelf stays on this device. Placing a tool doesn’t connect an account."}</p>
      </article>
    </dialog>
  );
}
