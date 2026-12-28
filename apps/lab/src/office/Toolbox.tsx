import { useId, useLayoutEffect, useRef, useState } from "react";
import { Equipment } from "./Equipment.tsx";
import { FlowDirector } from "../flow/Director.tsx";
import { LABEL_LIMIT, MACHINES, TOOLS, toolFor, toolLabel, type Machine, type Pin, type Stack, type ToolId } from "./stack.ts";
import { PROJECTS, type Project } from "./projects.ts";
import type { PersonalStack } from "./useStack.ts";
import type { Show } from "./useProject.ts";
import type { Plan } from "./plan.ts";
import "./toolbox.css";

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
          style={{ ...shelfLayout(plan, scale), zIndex: plan.wall + 31 }}>
          {stack.pins.map((pin, index) => {
            const tool = toolFor(pin);
            return (
              <button type="button" key={index} data-machine={tool?.machine} data-lit={lit === index || undefined}
                data-ticket={pin === "flow" ? stack.director.ticket ?? undefined : undefined} aria-haspopup="dialog"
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

function Editor({ pin, pins, onChoose, onCancel }: {
  pin: Pin; pins: Stack; onChoose: (pin: Pin) => void; onCancel: () => void;
}) {
  const [custom, setCustom] = useState(false);
  const [name, setName] = useState(typeof pin === "object" && pin ? pin.name : "");
  const [machine, setMachine] = useState<Machine>(toolFor(pin)?.machine ?? "console");
  const clean = toolLabel(name);
  if (custom) {
    return (
      <form className="custom-tool" onSubmit={(event) => {
        event.preventDefault();
        if (clean) onChoose({ name: clean, machine });
      }}>
        <label>Tool name
          <input type="text" placeholder="e.g. My editor" value={name} onChange={(e) => setName(e.target.value)}
            autoComplete="off" maxLength={LABEL_LIMIT} required />
        </label>
        <div className="pick-equipment" role="group" aria-label="Equipment">
          <span>Equipment</span> <strong>{MACHINES[machine].name}</strong>
          <div>
            {(Object.keys(MACHINES) as Machine[]).map((item) => (
              <button type="button" key={item} aria-label={MACHINES[item].name} title={MACHINES[item].name}
                aria-pressed={machine === item} onClick={() => setMachine(item)}>
                <Equipment machine={item} />
              </button>
            ))}
          </div>
        </div>
        <div className="tool-actions">
          <button type="button" onClick={() => setCustom(false)}>Back</button>
          <button className="tool-primary" type="submit" disabled={!clean}>Place tool</button>
        </div>
      </form>
    );
  }
  return (
    <>
      <div className="tool-actions">
        <button type="button" className="tool-primary" onClick={() => setCustom(true)}>Name my own</button>
        {pin && <button type="button" onClick={onCancel}>Cancel</button>}
      </div>
      <div className="tool-library">
        {(Object.keys(TOOLS) as ToolId[]).map((id) => {
          const tool = TOOLS[id];
          return (
            <button type="button" key={id} aria-pressed={id === pin} onClick={() => onChoose(id)}>
              <Equipment machine={tool.machine} />
              <span>{tool.name}{id !== pin && pins.includes(id) && <small>Swap</small>}</span>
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
  return <FlowDirector director={stack.director}
    close={stack.close} settings={() => stack.open(slot)}
    play={show?.available ? () => {
      show.start("film", stack.pins[slot] === "flow" ? slot : undefined);
      stack.close();
    } : undefined} queued={!!show?.run} />;
}

function StackSettings({ stack, show }: { stack: PersonalStack; show?: Show }) {
  const slot = stack.slot!;
  const dialog = useRef<HTMLDialogElement>(null);
  const header = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const [editing, setEditing] = useState(false);
  const pin = stack.pins[slot] ?? null;
  const tool = toolFor(pin);
  const machine = tool && MACHINES[tool.machine];
  const edit = editing || !tool;
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useLayoutEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [slot, edit]);
  function change(next: Pin) {
    stack.equip(slot, next);
    setEditing(false);
    header.current?.focus({ preventScroll: true });
  }
  function watch(project: Project) {
    if (!show?.available) return;
    show.start(project, slot);
    stack.close();
  }
  return (
    <dialog className="toolbox" ref={dialog} aria-labelledby={title} onCancel={stack.close}
      onClick={(event) => { if (event.target === dialog.current) stack.close(); }}>
      <article>
        <header>
          <h2 id={title} tabIndex={-1} ref={header}>My stack</h2>
          <button className="icon-button" type="button" onClick={stack.close} aria-label="Close my stack">×</button>
        </header>
        <div className="stack-slots" role="group" aria-label="Tool slots">
          {stack.pins.map((entry, i) => {
            const item = toolFor(entry);
            return (
              <button type="button" key={i} aria-pressed={slot === i}
                onClick={() => { stack.open(i); setEditing(false); }}>
                {item ? <Equipment machine={item.machine} /> : <span aria-hidden="true">+</span>}
                <bdi>{item?.name ?? "Slot " + (i + 1)}</bdi>
              </button>
            );
          })}
        </div>
        {edit ? <Editor key={slot} pins={stack.pins} pin={pin} onChoose={change} onCancel={() => setEditing(false)} /> :
          tool && machine && (
            <>
              <div className="tool-detail">
                <div>
                  <h3 dir="auto">{tool.name}</h3>
                  <span>{machine.name}</span>
                </div>
                {tool.href && (
                  <a href={tool.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
                    aria-label={`Open ${tool.name} in a new tab`}>Open
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 13 13 3M4 3h9v9" />
                    </svg>
                  </a>
                )}
              </div>
              {pin === "flow" ? (
                <button type="button" className="tool-play" onClick={() => stack.open(slot, true)}>
                  <span>Shape a video prompt<small>{stack.director.ticket || stack.director.draft.result ? "Return to your draft" : "Open the director"}</small></span>
                </button>
              ) : show && (
                <button type="button" className="tool-play" onClick={() => watch(machine.scene)} disabled={!show.available}>
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 2v16l14-8Z" /></svg>
                  <span>{PROJECTS[machine.scene]}<small>{show.available ? (show.run ? "Queue local scene" : "Play local scene") : "Resume a bot first"}</small></span>
                </button>
              )}
              <div className="tool-actions">
                <button type="button" onClick={() => setEditing(true)}>Change tool</button>
                <button type="button" onClick={() => change(null)}>Remove</button>
              </div>
            </>
          )}
        <p role="status">{stack.temporary ? "Storage is unavailable. Changes last until reload."
          : "Your shelf stays on this device. Placing a tool doesn’t connect an account."}</p>
      </article>
    </dialog>
  );
}
