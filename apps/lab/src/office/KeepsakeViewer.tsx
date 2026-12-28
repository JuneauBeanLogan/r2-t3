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

function Portrait({ model, daylight }: { model: Model; daylight: boolean }) {
  const glow = useId();
  return (
    <svg viewBox="0 0 330 174" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={glow}>
          <stop stopColor="#fff2be" stopOpacity=".86" />
          <stop offset="1" stopColor="#ffdd8c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <svg width="330" height="150"><Sky daylight={daylight} /></svg>
      <circle cx="165" cy="90" r="88" fill={`url(#${glow})`} />
      <path fill="#9f533f" d="M0 147H330V174H0Z" />
      <path fill="#dc9261" d="M0 147H330V169H0Z" />
      <path d="M0 147H330M14 155h73m-30 7h12m173-9h60m-50 8h70" stroke="#ffd090" strokeWidth="2" />
      <ellipse cx="165" cy="155" rx="98" ry="12" fill="#603036" opacity=".42" />
      <path d="M77 140v9a88 14 0 0 0 176 0v-9Z" fill="#582e35" />
      <ellipse cx="165" cy="140" rx="88" ry="14" fill="#efb372" stroke="#ffe9aa" strokeWidth="2" />
      <ellipse cx="165" cy="140" rx="58" ry="9" fill="#7a3830" opacity=".48" />
      <path fill="#ffe396" d="M165 152l2.5 4.5 5 2.5-5 2-2.5 5-2.5-5-5-2 5-2.5Z" />
      <g key={model} transform="translate(165 135) scale(1.85)">
        <g className="keepsake-reveal"><FinishedModel model={model} /></g>
        <path className="keepsake-glints" fill="#fff8c6"
          d="M-45-38l1.5 5 4 1.5-4 1.5-1.5 5-1.5-5-4-1.5 4-1.5ZM46-27l2 6 5 2-5 2-2 6-2-6-5-2 5-2ZM51-39l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" />
      </g>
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
  const title = useId();
  const [selected, setSelected] = useState(items[items.length - 1]!);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog className="keepsake-viewer" aria-labelledby={title} ref={dialog}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <article>
        <header>
          <h2 id={title}>Workshop keepsakes</h2>
          <button type="button" className="icon-button" aria-label="Close keepsakes" onClick={onClose}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <figure>
          <Portrait model={selected} daylight={daylight} />
          <figcaption aria-live="polite">{titles[selected]}</figcaption>
        </figure>
        <div className="keepsake-actions">
          {items.length > 1 && (
            <div className="keepsake-choices" role="group" aria-label="Choose a keepsake">
              {items.map((item) => (
                <button key={item} type="button" aria-label={titles[item]} aria-pressed={selected === item}
                  onClick={() => setSelected(item)}>
                  <svg viewBox="-41 -65 82 82" aria-hidden="true" focusable="false">
                    <FinishedModel model={item} />
                  </svg>
                </button>
              ))}
            </div>
          )}
          <button type="button" className="keepsake-replay" disabled={!available} onClick={() => onReplay(selected)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 8a6.3 6.3 0 1 1 1.7 5.6M3 3.5V8h4.5" />
            </svg>
            Watch again
          </button>
          {!available && <p>Resume a bot to watch again.</p>}
        </div>
      </article>
    </dialog>
  );
}
