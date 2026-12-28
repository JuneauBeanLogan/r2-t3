import { useMemo, useState } from "react";
import type { Agent, Approval, ComputerControlAction, LabState, Station } from "@r2-t3/shared";
import { controlComputer, nudgeAgent, resolveApproval, startDemoBurst } from "./api.ts";
import { FAMILY_BADGE, FAMILY_COLOR, KIND_COLOR } from "./avatars.ts";
import { Sprite } from "./Sprite.tsx";
import { useLab } from "./useLab.ts";

type Sheet = { kind: "agent"; agentId: string } | { kind: "computer" } | null;

function pendingApprovals(state: LabState): Approval[] {
  return state.approvals.filter((approval) => approval.status === "pending");
}

function occupant(state: LabState): Agent | undefined {
  const rig = state.computers.find((computer) => computer.stationId === "computer-rig");
  return state.agents.find((agent) => agent.id === rig?.occupantId);
}

export function App() {
  const { state, error } = useLab();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [nudge, setNudge] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [bursting, setBursting] = useState(false);

  const selected = useMemo(() => {
    if (!state || sheet?.kind !== "agent") return null;
    return state.agents.find((agent) => agent.id === sheet.agentId) ?? null;
  }, [sheet, state]);

  async function run(label: string, work: () => Promise<unknown>) {
    setBusy(label);
    setActionError(null);
    try {
      await work();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "action failed");
    } finally {
      setBusy(null);
    }
  }

  if (!state) {
    return (
      <main className="boot">
        <h1>R2-T3 Living Lab</h1>
        <p>{error ?? "Opening the studio floor…"}</p>
      </main>
    );
  }

  const approvals = pendingApprovals(state);
  const rig = state.computers.find((computer) => computer.stationId === "computer-rig");
  const rigAgent =
    occupant(state) ?? state.agents.find((agent) => agent.kind === "grok-bot");

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <h1>R2-T3 Living Lab</h1>
        </div>
        <div className="mode-pills">
          <span className={`pill mode-${state.mode}`}>{state.mode.replace("-", " ")}</span>
          <span className="pill">{state.agents.length} agents</span>
          {rig ? <span className="pill">{rig.mode}</span> : null}
          {approvals.length > 0 ? <span className="pill warn">{approvals.length} approval</span> : null}
          <button
            type="button"
            className="demo-burst"
            disabled={bursting}
            onClick={() => {
              void run("burst", async () => {
                setBursting(true);
                await startDemoBurst();
                window.setTimeout(() => setSheet({ kind: "computer" }), 11_200);
                window.setTimeout(() => setBursting(false), 15_000);
              });
            }}
          >
            {bursting ? "Bursting…" : "Demo Burst"}
          </button>
          <button type="button" className="rig-open" onClick={() => setSheet({ kind: "computer" })}>
            Open rig
          </button>
        </div>
      </header>

      <div className="stage">
        <section className="floor-wrap" aria-label="Living lab floor">
          <Floor
            state={state}
            onStation={(station) => {
              if (station.id === "computer-rig") setSheet({ kind: "computer" });
            }}
            onAgent={(agent) => {
              if (agent.kind === "grok-bot" || agent.kind === "skydive" || agent.computerStationId) {
                setSheet({ kind: "computer" });
              } else {
                setSheet({ kind: "agent", agentId: agent.id });
              }
            }}
          />
        </section>

        <Roster
          state={state}
          onAgent={(agent) => {
            if (agent.kind === "grok-bot" || agent.kind === "skydive" || agent.computerStationId) {
              setSheet({ kind: "computer" });
            } else {
              setSheet({ kind: "agent", agentId: agent.id });
            }
          }}
        />
      </div>

      <section className="ticker" aria-live="polite">
        <h2>Floor traffic</h2>
        <ol>
          {[...state.messages].slice(-4).reverse().map((message) => (
            <li key={message.id}>
              <strong>{message.from}</strong>
              <span>{message.text}</span>
            </li>
          ))}
        </ol>
        {state.milestones.length > 0 ? (
          <p className="milestone">
            Milestone: {state.milestones[state.milestones.length - 1]?.title}
          </p>
        ) : null}
      </section>

      <nav className="thumbbar" aria-label="Thumb controls">
        <button type="button" onClick={() => setSheet({ kind: "computer" })}>
          Rig
        </button>
        <button
          type="button"
          onClick={() => {
            if (approvals.length > 0) setSheet({ kind: "computer" });
            else {
              const waiting = state.agents.find((agent) => agent.status === "waiting");
              if (waiting) setSheet({ kind: "agent", agentId: waiting.id });
              else setSheet({ kind: "computer" });
            }
          }}
        >
          Approvals
        </button>
        <button
          type="button"
          onClick={() => {
            document.querySelector(".ticker")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        >
          Feed
        </button>
      </nav>

      {sheet?.kind === "agent" && selected ? (
        <AgentSheet
          agent={selected}
          state={state}
          onClose={() => setSheet(null)}
          onOpenRig={() => setSheet({ kind: "computer" })}
        />
      ) : null}

      {sheet?.kind === "computer" ? (
        <ComputerSheet
          state={state}
          rigMode={rig?.mode ?? "idle"}
          agent={rigAgent}
          nudge={nudge}
          setNudge={setNudge}
          busy={busy}
          error={actionError}
          onClose={() => setSheet(null)}
          onControl={(action) => run(action, () => controlComputer("computer-rig", action))}
          onNudge={(channel) => {
            const target = rigAgent ?? state.agents.find((agent) => agent.kind === "grok-bot");
            if (!target || !nudge.trim()) return;
            void run("nudge", async () => {
              await nudgeAgent(target.id, nudge.trim(), channel);
              setNudge("");
            });
          }}
          onVoice={() => {
            const Speech = window.SpeechRecognition ?? window.webkitSpeechRecognition;
            if (!Speech) {
              setActionError("Voice capture is not available in this browser. Type the nudge instead.");
              return;
            }
            const recognition = new Speech();
            recognition.lang = "en-US";
            recognition.onresult = (event: SpeechRecognitionEvent) => {
              const text = event.results[0]?.[0]?.transcript ?? "";
              setNudge(text);
            };
            recognition.start();
          }}
          onDecide={(id, decision) => run(decision, () => resolveApproval(id, decision))}
        />
      ) : null}
    </div>
  );
}

function Floor({
  state,
  onAgent,
  onStation,
}: {
  state: LabState;
  onAgent: (agent: Agent) => void;
  onStation: (station: Station) => void;
}) {
  return (
    <div className="floor">
      <div className="floor-grain" />
      {state.stations.map((station) => (
        <button
          key={station.id}
          type="button"
          className={`station station-${station.id}`}
          style={{ left: `${station.x}%`, top: `${station.y}%` }}
          onClick={() => onStation(station)}
        >
          <span className="station-kicker">{station.short}</span>
          <span className="station-name">{station.name}</span>
        </button>
      ))}
      {state.agents.map((agent, index) => {
        const station = state.stations.find((item) => item.id === agent.stationId);
        const peers = state.agents.filter((item) => item.stationId === agent.stationId);
        const peerIndex = peers.findIndex((item) => item.id === agent.id);
        const spread = (peerIndex - (peers.length - 1) / 2) * 7;
        return (
          <button
            key={agent.id}
            type="button"
            className={`pip status-${agent.status} kind-${agent.kind} family-${agent.modelFamily}`}
            style={{
              left: `${Math.min(90, Math.max(10, (station?.x ?? 50) + spread))}%`,
              top: `${Math.min(90, (station?.y ?? 50) + 20 + peerIndex * 9)}%`,
              zIndex: 2 + index,
              ["--agent" as string]:
                agent.modelFamily === "studio" || agent.modelFamily === "squad"
                  ? KIND_COLOR[agent.kind]
                  : FAMILY_COLOR[agent.modelFamily],
            }}
            onClick={() => onAgent(agent)}
            aria-label={`${agent.name}, ${FAMILY_BADGE[agent.modelFamily]}, ${agent.status}, at ${station?.name ?? agent.stationId}`}
          >
            <Sprite agent={agent} />
          </button>
        );
      })}
    </div>
  );
}

function Roster({
  state,
  onAgent,
}: {
  state: LabState;
  onAgent: (agent: Agent) => void;
}) {
  return (
    <section className="roster" aria-label="Agent roster">
      {state.agents.map((agent) => {
        const station = state.stations.find((item) => item.id === agent.stationId);
        return (
          <button
            key={agent.id}
            type="button"
            className={`roster-card status-${agent.status} kind-${agent.kind}`}
            style={{
              ["--agent" as string]:
                agent.modelFamily === "studio" || agent.modelFamily === "squad"
                  ? KIND_COLOR[agent.kind]
                  : FAMILY_COLOR[agent.modelFamily],
            }}
            onClick={() => onAgent(agent)}
          >
            <Sprite agent={agent} />
            <span className="roster-copy">
              <strong>{agent.name}</strong>
              <span>
                {FAMILY_BADGE[agent.modelFamily]} · {agent.status}
              </span>
              <span>{station?.name ?? agent.stationId}</span>
              {agent.speech ? <em>{agent.speech}</em> : null}
            </span>
          </button>
        );
      })}
    </section>
  );
}

function AgentSheet({
  agent,
  state,
  onClose,
  onOpenRig,
}: {
  agent: Agent;
  state: LabState;
  onClose: () => void;
  onOpenRig: () => void;
}) {
  const feed = state.messages.filter((message) => message.agentId === agent.id).slice(-8).reverse();
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside
        className="sheet"
        role="dialog"
        aria-labelledby="agent-sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <h2 id="agent-sheet-title">{agent.name}</h2>
            <p className="role">
              {agent.role} · {FAMILY_BADGE[agent.modelFamily]}
            </p>
          </div>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <p className="task">{agent.task || "No active task"}</p>
        <p className="status-line">
          {agent.status} · {state.stations.find((station) => station.id === agent.stationId)?.name ?? agent.stationId}
        </p>
        {agent.computerStationId ? (
          <button type="button" className="wide" onClick={onOpenRig}>
            Open computer controls
          </button>
        ) : null}
        <ol className="feed">
          {feed.map((message) => (
            <li key={message.id}>
              <strong>{message.from}</strong>
              <span>{message.text}</span>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

function ComputerSheet({
  state,
  rigMode,
  agent,
  nudge,
  setNudge,
  busy,
  error,
  onClose,
  onControl,
  onNudge,
  onVoice,
  onDecide,
}: {
  state: LabState;
  rigMode: string;
  agent: Agent | undefined;
  nudge: string;
  setNudge: (value: string) => void;
  busy: string | null;
  error: string | null;
  onClose: () => void;
  onControl: (action: ComputerControlAction) => void;
  onNudge: (channel: "text" | "voice") => void;
  onVoice: () => void;
  onDecide: (id: string, decision: "approve" | "deny") => void;
}) {
  const rig = state.computers.find((computer) => computer.stationId === "computer-rig");
  const approvals = pendingApprovals(state);
  const frame = rig?.frame;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside
        className="sheet computer-sheet"
        role="dialog"
        aria-labelledby="rig-sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <h2 id="rig-sheet-title">{agent?.name ?? "Computer Control Rig"}</h2>
            <p className="role">Computer Control Rig</p>
          </div>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="peek" aria-label="Live screen peek">
          <div className="peek-chrome">
            <span>{frame?.kind ?? "terminal"}</span>
            <span>{frame?.title ?? "No frame yet"}</span>
            <span className={`mode-dot mode-${rigMode}`}>{rigMode}</span>
          </div>
          <pre>{(frame?.lines ?? ["awaiting first frame"]).join("\n")}</pre>
        </div>

        <div className="control-row">
          <button type="button" disabled={busy !== null} onClick={() => onControl("pause")}>
            Pause
          </button>
          <button type="button" className="copper" disabled={busy !== null} onClick={() => onControl("takeover")}>
            Take Over
          </button>
          <button type="button" disabled={busy !== null} onClick={() => onControl("handback")}>
            Hand Back
          </button>
        </div>
        {rigMode === "paused" ? (
          <button type="button" className="wide" disabled={busy !== null} onClick={() => onControl("resume")}>
            Resume
          </button>
        ) : null}

        <label className="nudge">
          <span>Mid-task nudge</span>
          <textarea
            value={nudge}
            onChange={(event) => setNudge(event.target.value)}
            placeholder="Redirect without aborting the run"
            rows={2}
          />
        </label>
        <div className="control-row nudge-row">
          <button type="button" onClick={onVoice}>
            Voice
          </button>
          <button type="button" className="amber" disabled={!nudge.trim()} onClick={() => onNudge("text")}>
            Send nudge
          </button>
        </div>

        {approvals.length > 0 ? (
          <section className="approvals">
            <h3>Gated approvals</h3>
            {approvals.map((approval) => (
              <article key={approval.id} className="approval-card">
                <h4>{approval.title}</h4>
                <p>{approval.detail}</p>
                <code>{approval.command}</code>
                <div className="control-row">
                  <button type="button" className="amber" onClick={() => onDecide(approval.id, "approve")}>
                    Approve
                  </button>
                  <button type="button" className="danger" onClick={() => onDecide(approval.id, "deny")}>
                    Deny
                  </button>
                </div>
              </article>
            ))}
          </section>
        ) : (
          <p className="muted">No gated approvals waiting.</p>
        )}
        {error ? <p className="error">{error}</p> : null}
      </aside>
    </div>
  );
}

declare global {
  interface Window {
    SpeechRecognition?: { new (): SpeechRecognition };
    webkitSpeechRecognition?: { new (): SpeechRecognition };
  }
  interface SpeechRecognition extends EventTarget {
    lang: string;
    start: () => void;
    onresult: ((event: SpeechRecognitionEvent) => void) | null;
  }
  interface SpeechRecognitionEvent {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }
}
