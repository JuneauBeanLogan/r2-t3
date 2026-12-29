import { useEffect, useState } from "react";
import { analyzeOps, safePulse, publicHostLabel, type LabState } from "@r2-t3/shared";
import "./insights.css";

export function freshness(at: string | undefined, now: number) {
  if (typeof at !== "string" || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(at)) return "never";
  const seconds = Math.floor((now - Date.parse(at)) / 1000);
  if (!Number.isFinite(seconds)) return "never";
  if (seconds < 60) return "just now";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m ago";
  if (seconds < 86400) return Math.floor(seconds / 3600) + "h ago";
  return Math.floor(seconds / 86400) + "d ago";
}

// Only constants and derived primitives cross the clipboard boundary. Even
// display labels are operator input and can contain arbitrary private text.
export function fleetSnapshot(state: LabState, now: number, disconnected = false) {
  const pending = new Set(state.approvals.filter(a => a.status === "pending").map(a => a.agentId));
  const threads = state.agents.filter(a => a.kind === "t3-thread");
  const hosts = (state.environments ?? []).map((host, index) => {
    const status = disconnected ? "disconnected" :
      host.status === "live" || host.status === "stale" ? host.status : "degraded";
    const attention = threads.filter(a => a.environmentId === host.environmentId &&
      (pending.has(a.id) || a.status === "waiting" || a.status === "blocked" || (!a.threadId && a.status === "paused")));
    return {
      label: publicHostLabel(host.label, index),
      status, freshness: freshness(host.lastSyncAt, now),
      attention: attention.length + Number(status !== "live"),
    };
  });
  const journal = state.journal;
  const flags = journal ? {
    overBudget: journal.overBudget === true,
    compactionFailed: journal.compactionFailed === true,
    recoveredTail: Number.isSafeInteger(journal.recoveredTails) && journal.recoveredTails > 0,
  } : null;
  return {
    hosts,
    opsTelemetry: analyzeOps(state),
    researchPulse: safePulse(state.researchPulse),
    summary: {
      live: hosts.filter(h => h.status === "live").length,
      stale: hosts.filter(h => h.status === "stale").length,
      degraded: hosts.filter(h => h.status === "degraded").length,
      disconnected: hosts.filter(h => h.status === "disconnected").length,
      attention: hosts.reduce((sum, h) => sum + h.attention, 0) + Object.values(flags ?? {}).filter(Boolean).length,
      active: threads.filter(a => a.status === "working").length,
      approvals: threads.filter(a => pending.has(a.id)).length,
      failed: threads.filter(a => a.status === "blocked").length,
    },
    journal: flags,
    boardLaws: ["Cross-family critique", "Artifact required", "Three-hop limit", "Roster and pitch URL checks"],
  };
}

export async function copyFleetSnapshot(state: LabState, now: number, disconnected: boolean) {
  const json = JSON.stringify(fleetSnapshot(state, now, disconnected), null, 2);
  try {
    await navigator.clipboard.writeText(json);
    return "done";
  } catch { return json; }
}

export function FleetInsights({ state, disconnected }: { state: LabState; disconnected: boolean }) {
  const [now, setNow] = useState(Date.now);
  const [result, setResult] = useState<string>();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const { hosts, summary: s, opsTelemetry } = fleetSnapshot(state, now, disconnected);
  async function copy() {
    setResult(await copyFleetSnapshot(state, Date.now(), disconnected));
  }
  return <section className="fleet-insights" aria-label="Fleet insights">
    <strong>{disconnected ? s.disconnected + " disconnected" : `${s.live} live · ${s.stale} stale · ${s.degraded} degraded`}</strong>
    <span>{s.active} active · {s.approvals} awaiting approval · {s.failed} failed</span>
    <div>{hosts.map((h, i) => <span key={i}>{h.label} · {h.freshness}</span>)}</div>
    <OpsEfficiency telemetry={opsTelemetry} />
    <button type="button" onClick={copy}>Copy sanitized fleet snapshot</button>
    {result === "done" ? <span role="status">Fleet receipt copied</span> : result &&
      <textarea aria-label="Select fleet receipt to copy" readOnly onFocus={e => e.currentTarget.select()} value={result} />}
  </section>;
}

function duration(ms: number | null) {
  if (ms === null) return "—";
  if (ms < 1000) return Math.round(ms) + "ms";
  if (ms < 60000) return (ms / 1000).toFixed(1) + "s";
  return (ms / 60000).toFixed(1) + "m";
}

export function OpsEfficiency({ telemetry }: { telemetry: ReturnType<typeof analyzeOps> }) {
  const { hosts, signals, hints } = telemetry;
  const count = Object.values(signals).reduce((sum, n) => sum + n, 0);
  return <section aria-label="Ops Efficiency" className="ops-efficiency">
    <strong className="ops-title">Ops Efficiency · {count} {count === 1 ? "signal" : "signals"}</strong>
    <p>Recent milestone gaps · median / p95. Completion share excludes unknown outcomes.</p>
    {!hosts.length && <p>No milestones observed yet.</p>}
    <ol aria-label="Host efficiency" tabIndex={0}>
      {hosts.map((h, index) => <li key={index}>
        <strong>{h.label} · {duration(h.medianMs)} / {duration(h.p95Ms)}</strong><br />
        {h.completionRatio === null ? "—" : Math.round(h.completionRatio * 100) + "%"} complete
        {" · "}{h.stalls} stalls · {h.errors} errors
      </li>)}
    </ol>
    {count > 0 && <p>{signals["retry-loop"]} retries · {signals["stale-hold"]} repeated holds
      {" · "}{signals["quota-wait"]} quota waits · {signals["compaction-churn"]} compaction alerts</p>}
    {hints.length > 0 && <ul>{hints.map(hint => <li key={hint}>{hint}</li>)}</ul>}
  </section>;
}
