import { useLayoutEffect, useRef } from "react";
import type { Feed } from "./connection.ts";
import type { Tab } from "./navigation/compass.ts";
import { availableRoutes } from "./navigation/useKeyboardNav.ts";
import "./beta-guide.css";

export function readiness({ state, link }: Feed) {
  const simulation = state.mode === "simulator";
  const connected = link === "live";
  const hosts = state.environments ?? [];
  const healthy = connected ? hosts.filter(h => h.status === "live").length : 0;
  const journal = state.journal;
  return {
    connection: link === "reconnecting" ? "Reconnecting" : link === "local" ? "Local demo" :
      state.mode === "t3-degraded" ? "Live · T3 stale" : "Live",
    hosts: hosts.length ? healthy + "/" + hosts.length : simulation ? "Demo only" :
      connected && state.mode === "t3-live" ? "1/1" : "0/1",
    journal: !journal ? "Not reported" : journal.compactionFailed ? "Compaction failed" :
      journal.overBudget ? "Over budget" : journal.recoveredTails > 0 ? "Recovered" : "OK",
  };
}

export function BetaGuide({ lab, tabs, onClose }: { lab: Feed; tabs: readonly Tab[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const { connection, hosts, journal } = readiness(lab);
  const simulation = lab.state.mode === "simulator";
  return <dialog className="beta-guide" ref={dialog} aria-labelledby="guide-title" onClose={onClose}>
    <header>
      <h2 id="guide-title">Beta Guide</h2>
      <button type="button" onClick={() => dialog.current?.close()}>Close guide</button>
    </header>
    <h3>{simulation ? "Simulator Demo" : "Read-Only Fleet Monitor"}</h3>
    <p className="guide-lock">Live-Control HOLD: ON — viewing only, no commands sent</p>
    <p>{simulation ? "Studio actions run in the simulator. They cannot control T3 threads." :
      "Use T3 Code to respond to requests or change a thread."}</p>
    {lab.link === "reconnecting" && <p className="guide-warning">Showing the last snapshot. Host health is unconfirmed.</p>}
    <h3>Readiness checklist</h3>
    <dl aria-live="polite">
      <dt>Connection</dt><dd>{connection}</dd>
      <dt>Hosts healthy</dt><dd>{hosts}</dd>
      <dt>Journal</dt><dd>{journal}</dd>
      <dt>Board Laws</dt><dd>Active</dd>
      <dt>External Vendors</dt><dd>Disconnected</dd>
    </dl>
    <h3>Keyboard shortcuts</h3>
    <ul>
      {availableRoutes(tabs, lab.state.mode).map(route =>
        <li key={route.key}><kbd>{route.key}</kbd> {route.label}</li>)}
      <li><kbd>?</kbd> Beta Guide</li>
      <li><kbd>Esc</kbd> Close dialog</li>
    </ul>
  </dialog>;
}
