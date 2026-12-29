import { useState } from "react";
import type { EnvironmentHealth, LabState } from "@r2-t3/shared";
import { hostLabel } from "./environment.ts";

export function journalWarnings(journal: LabState["journal"]) {
  const warnings: string[] = [];
  if (journal?.overBudget) warnings.push("Journal exceeds its storage budget. Check free disk space.");
  if (journal?.recoveredTails) warnings.push(`Journal recovered from a damaged tail (${journal.recoveredTails} total). Recent history may be incomplete.`);
  if (journal?.compactionFailed) warnings.push("Journal compaction failed. Check disk space and permissions.");
  return warnings;
}

export function Triage({ hosts, counts, selected, select, only, toggle, warnings, disconnected }: {
  hosts: EnvironmentHealth[];
  counts: Map<string, number>;
  selected?: string;
  select: (id?: string) => void;
  only: boolean;
  toggle: () => void;
  warnings: string[];
  disconnected: boolean;
}) {
  const unhealthy = hosts.filter(h => (!selected || h.environmentId === selected) && h.status !== "live");
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0) + warnings.length;
  return <>
    {hosts.length > 0 && <>
      <div className="triage-hosts" role="group" aria-label="Filter by host">
        <button type="button" aria-pressed={!selected} onClick={() => select()}>All <b>{total}</b></button>
        {hosts.map(host => {
          const id = host.environmentId;
          const status = disconnected ? "disconnected" : host.status;
          return <button type="button" key={id} aria-pressed={selected === id} onClick={() => select(id)}>
            <i data-health={status} aria-hidden="true" />
            <bdi>{hostLabel(host, hosts)}</bdi>
            <span className="visually-hidden"> {status}, attention </span>
            <b>{counts.get(id) ?? 0}</b>
          </button>;
        })}
      </div>
      <button type="button" className="triage-only" aria-pressed={only} onClick={toggle}>
        <span aria-hidden="true">{only ? "✓" : "◇"}</span> Needs attention
      </button>
    </>}
    {(unhealthy.length > 0 || warnings.length > 0) && (
      <div className="triage-notice" role="status">
        {unhealthy.map(host => <p key={host.environmentId}>
          <strong>{hostLabel(host, hosts)} · {host.status}</strong>
          {host.status === "stale" ? " · Showing last known state." : " · Waiting for first sync."}
        </p>)}
        {warnings.map(text => <p key={text}>{text}</p>)}
      </div>
    )}
  </>;
}

// The bus exposes an environment-scoped hash, never an upstream deep link.
export function threadReference(id: string | null) {
  return id && /^t3-thread_[a-f0-9]{32}$/.test(id) ? "t3-thread://" + id.slice(10) : null;
}

export async function copyThreadReference(id: string | null) {
  const ref = threadReference(id);
  if (!ref) return;
  try {
    await navigator.clipboard.writeText(ref);
    return "copied" as const;
  } catch {
    return "manual" as const;
  }
}

export function CopyReference({ id }: { id: string | null }) {
  const [result, setResult] = useState<"copied" | "manual">();
  const ref = threadReference(id);
  if (!ref) return null;
  return <div className="triage-reference">
    <span>Thread {ref.slice(-6).toUpperCase()}</span>
    <button type="button" onClick={async () => setResult(await copyThreadReference(id))}>Copy thread reference</button>
    <span role="status">{result === "copied" ? "Copied" : result === "manual" && <>Select to copy <code>{ref}</code></>}</span>
  </div>;
}
