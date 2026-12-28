import { useId, useLayoutEffect, useRef, useState } from "react";
import { Sky } from "./Sky.tsx";
import { FinishedModel } from "./Workbench.tsx";
import type { Model } from "./projects.ts";
import "./keepsake-viewer.css";

const titles = {
  rocket: "Tiny rocket",
  garden: "Tiny garden",
  print: "Northern lights",
  note: "Paper plane",
  film: "Moonlight voyage",
};

function Portrait({ model }: { model: Model }) {
  const glow = useId();
  return (
    <svg className="keepsake-portrait" viewBox="-82 -91 164 128" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={glow}>
          <stop stopColor="#fff6bd" stopOpacity=".82" />
          <stop offset="1" stopColor="#ffdd8c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cy="-27" r="61" fill={`url(#${glow})`} />
      <g fill="none" stroke="#ffebae" strokeWidth=".45">
        <ellipse cy="-27" rx="68" ry="25" transform="rotate(-19 0 -27)" opacity=".55" />
        <circle cy="-27" r="50" strokeDasharray=".5 3.24" />
      </g>
      <g className="keepsake-glints" fill="#fff2bd">
        <path d="M-46-60l1.5 5 4 1.5-4 1.5-1.5 5-1.5-5-4-1.5 4-1.5ZM51-23l2 6 5 2-5 2-2 6-2-6-5-2 5-2ZM57-31l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" />
        <circle cx="-55" cy="6" r="1.6" />
        <circle cx="34" cy="-61" r="1.2" />
      </g>
      <g className="keepsake-reveal" key={model}><FinishedModel model={model} /></g>
    </svg>
  );
}

export function KeepsakeViewer({ items, daylight, available, onReplay, onClose }: {
  items: Model[];
  daylight: boolean;
  available: boolean;
  onReplay: (model: Model) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const start = useRef(0);
  const title = useId();
  const [selected, setSelected] = useState(items[items.length - 1]!);
  const index = items.indexOf(selected);
  const multiple = items.length > 1;
  const wrap = (position: number) => (position + items.length) % items.length;
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog className="keepsake-viewer" aria-labelledby={title} ref={dialog}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={(event) => {
        if (!choices.current || event.altKey || event.ctrlKey || event.metaKey) return;
        const buttons = Array.from(choices.current.querySelectorAll("button"));
        const focused = buttons.findIndex((button) => event.target === button);
        const current = focused < 0 ? index : focused;
        let target: number;
        switch (event.key) {
          case "ArrowLeft": target = wrap(current - 1); break;
          case "ArrowRight": target = wrap(current + 1); break;
          case "Home": target = 0; break;
          case "End": target = items.length - 1; break;
          default: return;
        }
        event.preventDefault();
        setSelected(items[target]!);
        buttons[target]?.focus();
      }}>
      <article>
        <header>
          <h2 id={title}>Workshop keepsakes</h2>
          <button type="button" className="icon-button" aria-label="Close keepsakes" onClick={onClose}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <figure>
          <figcaption aria-live="polite" aria-atomic="true">
            {multiple && <span>{index + 1} / {items.length}</span>}
            {titles[selected]}
          </figcaption>
          <div className="keepsake-lake" data-browse={multiple}
            onPointerDown={(event) => {
              if (!multiple || !event.isPrimary || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              start.current = event.clientX;
            }}
            onPointerMove={(event) => {
              if (multiple && event.isPrimary && event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.style.setProperty("--drift", (event.clientX - start.current) / 3 + "px");
              }
            }}
            onLostPointerCapture={(event) => event.currentTarget.style.removeProperty("--drift")}
            onPointerUp={(event) => {
              if (!multiple || !event.isPrimary || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const dx = event.clientX - start.current;
              if (Math.abs(dx) > 36) setSelected(items[wrap(index - Math.sign(dx))]!);
            }}>
            <div className="keepsake-horizon"><Sky daylight={daylight} /></div>
            <Portrait model={selected} />
          </div>
        </figure>
        <div className="keepsake-actions">
          {multiple && (
            <div className="keepsake-choices" role="group" aria-label="Choose a keepsake" ref={choices}>
              <svg viewBox="0 0 100 30" aria-hidden="true">
                <path d="M0 29.75Q50 2.25 100 29.75" fill="none" stroke="#aedcd7" strokeWidth=".35" />
              </svg>
              {/* Match the arc. Each slot sits 2.2% × distance² below its midpoint. */}
              {items.map((item, i) => (
                <button key={item} type="button" aria-label={titles[item]} aria-pressed={selected === item}
                  style={{ top: 2.2 * (i - (items.length - 1) / 2) ** 2 + "cqw" }}
                  onClick={() => setSelected(item)}>
                  <svg viewBox="-41 -65 82 82" aria-hidden="true" focusable="false">
                    <FinishedModel model={item} />
                  </svg>
                </button>
              ))}
            </div>
          )}
          <button type="button" className="keepsake-replay" disabled={!available} onClick={() => onReplay(selected)}>
            <svg viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="31" stroke="currentColor" fill="none" strokeDasharray="1 3.06" />
              <circle cx="32" cy="32" r="26" fill="currentColor" />
              <path d="M26 23Q26 21 28 22L43 31Q45 32 43 33L28 42Q26 43 26 41Z" fill="#10303a" />
            </svg>
            Watch again
          </button>
          {!available && <p>Resume a bot to watch again.</p>}
        </div>
      </article>
    </dialog>
  );
}
