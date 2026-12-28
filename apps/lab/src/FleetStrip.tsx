import { useState } from "react";
import type { FleetNode, LabState } from "@r2-t3/shared";

const QUOTA_LABELS: Array<{ key: keyof FleetNode["quotas"]; label: string }> = [
  { key: "grok", label: "Grok" },
  { key: "duet", label: "Duet" },
  { key: "astra", label: "Astra" },
  { key: "gemini", label: "Neon" },
  { key: "muse", label: "Muse" },
];

export function FleetStrip({
  fleet,
  onNode,
}: {
  fleet: LabState["fleet"];
  onNode: (node: FleetNode) => void;
}) {
  const [open, setOpen] = useState(false);
  const nodes = fleet ?? [];

  return (
    <section className="fleet-strip" aria-label="Fleet telemetry">
      <button type="button" className="fleet-line" onClick={() => setOpen((value) => !value)}>
        <span className="synth-badge">SYNTHETIC</span>
        {nodes.map((node, index) => (
          <span key={node.id} className="fleet-chip">
            {index > 0 ? " · " : ""}
            {node.name} {node.load}
          </span>
        ))}
      </button>
      {open ? (
        <div className="fleet-expand">
          {nodes.map((node) => (
            <button key={node.id} type="button" className="fleet-node" onClick={() => onNode(node)}>
              <span className="telemetry">{node.name}</span>
              <span className="load-bar" aria-hidden="true">
                <i style={{ width: `${node.load}%` }} />
              </span>
              <span className="quota-row">
                {QUOTA_LABELS.map((quota) => (
                  <span key={quota.key} className="quota">
                    {quota.label}
                    <i style={{ width: `${node.quotas[quota.key]}%` }} />
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function FleetSheet({
  node,
  onClose,
  onShift,
}: {
  node: FleetNode;
  onClose: () => void;
  onShift: () => void;
}) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="sheet" role="dialog" aria-labelledby="fleet-sheet-title" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <h2 id="fleet-sheet-title">{node.name}</h2>
            <span className="synth-badge">SYNTHETIC</span>
            <p className="role telemetry">Fleet node · simulated telemetry</p>
          </div>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <p className="telemetry">LOAD {node.load} · CPU HEADROOM {node.cpuHeadroom} · {node.thermalC}°C</p>
        <p className="muted">Worktrees: {node.worktrees.join(" · ") || "none"}</p>
        <button type="button" className="wide amber" onClick={onShift}>
          Shift Swarm Load
        </button>
      </aside>
    </div>
  );
}
