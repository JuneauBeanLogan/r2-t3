import { useMemo, useState } from "react";
import { MODEL_FAMILIES, type ModelFamily } from "@r2-t3/shared";
import type { BusFrame } from "./busFrames.ts";

export function BusInspector({
  frames,
  open,
  onToggle,
}: {
  frames: BusFrame[];
  open: boolean;
  onToggle: () => void;
}) {
  const [family, setFamily] = useState<ModelFamily | "all">("all");
  const visible = useMemo(
    () => (family === "all" ? frames : frames.filter((frame) => frame.family === family)).slice(-24).reverse(),
    [family, frames],
  );

  if (!open) return null;

  return (
    <div className="sheet-backdrop" onClick={onToggle}>
      <aside
        className="sheet bus-inspector open"
        role="dialog"
        aria-label="Studio Bus Inspector"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <h2>Bus</h2>
            <p className="role telemetry">{frames.length} frames</p>
          </div>
          <button type="button" className="ghost" onClick={onToggle}>
            Close
          </button>
        </header>
        <div className="bus-filters" role="toolbar" aria-label="Model family filters">
          <button type="button" className={family === "all" ? "picked" : ""} onClick={() => setFamily("all")}>
            All
          </button>
          {MODEL_FAMILIES.map((item) => (
            <button
              key={item}
              type="button"
              className={family === item ? "picked" : ""}
              onClick={() => setFamily(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <ol className="bus-frames">
          {visible.length === 0 ? <li className="muted">No frames for this family.</li> : null}
          {visible.map((frame) => (
            <li key={`${frame.seq}-${frame.atMs}`}>
              <span className="telemetry">
                #{String(frame.seq).padStart(4, "0")} · {frame.atMs} · {frame.type}
              </span>
              <span>
                {frame.family}
                {frame.agentId ? ` · ${frame.agentId}` : ""} · {frame.summary}
              </span>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
