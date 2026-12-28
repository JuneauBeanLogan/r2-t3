import { useEffect, useMemo, useState } from "react";
import type { Agent, Approval, ComputerControlAction, LabState, Station } from "@r2-t3/shared";
import { controlComputer, nudgeAgent, publishDebateTurn, resolveApproval, startDemoBurst } from "./api.ts";
import { consensusText, debateLines } from "./pairup.ts";
import { missionWhisper } from "./whisper.ts";
import { FAMILY_BADGE, FAMILY_COLOR, KIND_COLOR } from "./avatars.ts";
import { stationTone, useWalkPoses } from "./motion.ts";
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
  const { state: liveState, error, history, offline } = useLab();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [nudge, setNudge] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [bursting, setBursting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pairPick, setPairPick] = useState<string[]>([]);
  const [pairing, setPairing] = useState(false);
  const [consensus, setConsensus] = useState<string | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 4>(1);
  const replayState = replayOpen && history[replayIndex] ? history[replayIndex]!.state : null;
  const state = replayState ?? liveState;
  const poses = useWalkPoses(state);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!replaying || history.length === 0) return;
    const timer = window.setInterval(() => {
      setReplayIndex((index) => {
        if (index >= history.length - 1) {
          setReplaying(false);
          return index;
        }
        return index + 1;
      });
    }, replaySpeed === 4 ? 250 : 1000);
    return () => window.clearInterval(timer);
  }, [replaying, replaySpeed, history.length]);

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
        <p className="origin-stamp">Built in Alaska · 64.8°N</p>
        <p>{error ?? "Loading lab state…"}</p>
      </main>
    );
  }

  const approvals = pendingApprovals(state);
  const rig = state.computers.find((computer) => computer.stationId === "computer-rig");
  const rigAgent =
    occupant(state) ?? state.agents.find((agent) => agent.kind === "grok-bot");
  const whisper = missionWhisper(liveState ?? state);

  async function runPair(ids: string[]) {
    if (!liveState || ids.length < 2) return;
    const a = liveState.agents.find((agent) => agent.id === ids[0]);
    const b = liveState.agents.find((agent) => agent.id === ids[1]);
    if (!a || !b) return;
    setPairing(true);
    setConsensus(null);
    const aLines = debateLines(a);
    const bLines = debateLines(b);
    for (let turn = 0; turn < 3; turn += 1) {
      await publishDebateTurn(a, aLines[turn]!);
      await new Promise((resolve) => window.setTimeout(resolve, 900));
      await publishDebateTurn(b, bLines[turn]!);
      await new Promise((resolve) => window.setTimeout(resolve, 900));
    }
    setConsensus(consensusText(a, b));
    setPairing(false);
    setPairPick([]);
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-row">
          <h1>R2-T3 Living Lab</h1>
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
        </div>
        <p className="origin-stamp">Built in Alaska · 64.8°N</p>
      </header>

      <button
        type="button"
        className="whisper"
        onClick={() => {
          if (whisper.kind === "approval" || whisper.kind === "takeover") setSheet({ kind: "computer" });
          else if (whisper.kind === "agent") setSheet({ kind: "agent", agentId: whisper.agentId });
          else {
            void run("burst", async () => {
              setBursting(true);
              await startDemoBurst();
              window.setTimeout(() => setSheet({ kind: "computer" }), 11_200);
              window.setTimeout(() => setBursting(false), 15_000);
            });
          }
        }}
      >
        {whisper.text}
      </button>

      <div className="jarvis-row">
        <button
          type="button"
          className="pair-up"
          disabled={pairing}
          onClick={() => {
            if (pairPick.length === 2) void runPair(pairPick);
            else void runPair(["duet", "astra"]);
          }}
        >
          {pairing ? "Pairing…" : "Pair Up"}
        </button>
        <button
          type="button"
          className="replay-pill"
          onClick={() => {
            setReplayOpen((open) => !open);
            setReplayIndex(Math.max(0, history.length - 1));
            setReplaying(false);
          }}
        >
          Replay
        </button>
        {offline ? <span className="pill">sample floor</span> : null}
      </div>

      {replayOpen ? (
        <div className="replay-bar">
          <button type="button" onClick={() => setReplaying((value) => !value)}>
            {replaying ? "Pause" : "Play"}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(0, history.length - 1)}
            value={Math.min(replayIndex, Math.max(0, history.length - 1))}
            onChange={(event) => {
              setReplaying(false);
              setReplayIndex(Number(event.target.value));
            }}
            aria-label="Replay scrubber"
          />
          <button type="button" onClick={() => setReplaySpeed((speed) => (speed === 1 ? 4 : 1))}>
            {replaySpeed}x
          </button>
        </div>
      ) : null}

      {consensus ? (
        <article className="consensus-card">
          <h2>Consensus Upgrade</h2>
          <p>{consensus}</p>
          <div className="control-row">
            <button
              type="button"
              className="amber"
              onClick={() => {
                setConsensus(null);
                setToast("Upgrade shipped");
              }}
            >
              Ship
            </button>
            <button
              type="button"
              onClick={() => {
                setConsensus(null);
                setToast("Upgrade dismissed");
              }}
            >
              Dismiss
            </button>
          </div>
        </article>
      ) : null}

      <div className="stage">
        <section className="floor-wrap" aria-label="Living lab floor">
          <Floor
            state={state}
            poses={poses}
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
          picked={pairPick}
          onAgent={(agent) => {
            if (pairPick.length > 0 || pairing) {
              setPairPick((prev) => {
                if (prev.includes(agent.id)) return prev.filter((id) => id !== agent.id);
                const next = [...prev, agent.id].slice(-2);
                if (next.length === 2) void runPair(next);
                return next;
              });
              return;
            }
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

      <footer className="origin-footer">
        <p className="origin-stamp">Built in Alaska · 64.8°N</p>
        <p className="math-stamp">Math: 26.4× modeled leverage</p>
        <p className="builder-stamp">J Logan K · @JuneauBeanLogan</p>
      </footer>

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
          onControl={(action) =>
            run(action, async () => {
              await controlComputer("computer-rig", action);
              setToast(
                action === "pause"
                  ? "Rig paused"
                  : action === "takeover"
                    ? "You have the machine"
                    : action === "handback"
                      ? "Handed back to Grok Bot"
                      : "Rig resumed",
              );
            })
          }
          onNudge={(channel) => {
            const target = rigAgent ?? state.agents.find((agent) => agent.kind === "grok-bot");
            if (!target || !nudge.trim()) return;
            void run("nudge", async () => {
              await nudgeAgent(target.id, nudge.trim(), channel);
              setNudge("");
              setToast(channel === "voice" ? "Voice nudge sent" : "Text nudge sent");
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
          onDecide={(id, decision) =>
            run(decision, async () => {
              await resolveApproval(id, decision);
              setToast(decision === "approve" ? "Approved" : "Denied");
            })
          }
        />
      ) : null}
      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function Floor({
  state,
  poses,
  onAgent,
  onStation,
}: {
  state: LabState;
  poses: Record<string, { x: number; y: number; walking: boolean }>;
  onAgent: (agent: Agent) => void;
  onStation: (station: Station) => void;
}) {
  const handoff = useMemo(() => {
    const recent = state.messages.slice(-2);
    if (recent.length < 2) return null;
    const from = state.agents.find((agent) => agent.id === recent[0]?.agentId);
    const to = state.agents.find((agent) => agent.id === recent[1]?.agentId);
    if (!from || !to || from.id === to.id) return null;
    const a = poses[from.id];
    const b = poses[to.id];
    if (!a || !b) return null;
    return { from: a, to: b, key: recent[1]?.id ?? "handoff" };
  }, [poses, state.agents, state.messages]);

  return (
    <div className="floor">
      <div className="floor-grid" />
      {handoff ? (
        <svg className="handoff-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path
            key={handoff.key}
            className="handoff-arc"
            d={`M ${handoff.from.x} ${handoff.from.y} Q ${(handoff.from.x + handoff.to.x) / 2} ${Math.min(handoff.from.y, handoff.to.y) - 12} ${handoff.to.x} ${handoff.to.y}`}
          />
        </svg>
      ) : null}
      {state.stations.map((station) => (
        <button
          key={station.id}
          type="button"
          className={`station station-${station.id} tone-${stationTone(station, state)}`}
          style={{ left: `${station.x}%`, top: `${station.y}%` }}
          onClick={() => onStation(station)}
        >
          <span className="station-kicker">{station.short}</span>
          <span className="station-name">{station.name}</span>
        </button>
      ))}
      {state.agents.map((agent, index) => {
        const station = state.stations.find((item) => item.id === agent.stationId);
        const pose = poses[agent.id];
        return (
          <button
            key={agent.id}
            type="button"
            className={`pip status-${agent.status} kind-${agent.kind} family-${agent.modelFamily}${pose?.walking ? " walking" : ""}`}
            style={{
              left: `${pose?.x ?? 50}%`,
              top: `${pose?.y ?? 50}%`,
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
  picked,
  onAgent,
}: {
  state: LabState;
  picked: string[];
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
            className={`roster-card status-${agent.status} kind-${agent.kind}${picked.includes(agent.id) ? " picked" : ""}`}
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
              <span>{agent.role}</span>
              <span className="telemetry">
                {FAMILY_BADGE[agent.modelFamily]} · {agent.status} · {station?.short ?? agent.stationId}
              </span>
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
        <p className="status-line telemetry">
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

        <LivePeek frame={frame} rigMode={rigMode} />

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
            Voice · Liora
          </button>
          <span className="voice-badge">Voice: Liora 1.0x</span>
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

function LivePeek({
  frame,
  rigMode,
}: {
  frame: LabState["computers"][number]["frame"] | undefined;
  rigMode: string;
}) {
  const lines = frame?.lines ?? ["awaiting first frame"];
  const [visible, setVisible] = useState(1);
  const frozen = rigMode === "paused" || rigMode === "taken-over";

  useEffect(() => {
    setVisible(1);
  }, [frame?.capturedAt, frame?.title]);

  useEffect(() => {
    if (frozen) return;
    const timer = window.setInterval(() => {
      setVisible((count) => (count >= lines.length ? 1 : count + 1));
    }, 700);
    return () => window.clearInterval(timer);
  }, [frozen, lines.length]);

  return (
    <div className={`peek mode-${rigMode}`} aria-label="Live screen peek">
      <div className="peek-chrome">
        <span>{frame?.kind ?? "terminal"}</span>
        <span>{frame?.title ?? "No frame yet"}</span>
        <span className={`mode-dot mode-${rigMode}`}>{rigMode}</span>
      </div>
      {rigMode === "taken-over" ? <p className="takeover-banner">You have the machine</p> : null}
      {rigMode === "paused" ? <p className="pause-banner">Peek frozen</p> : null}
      <pre>
        {lines.slice(0, visible).join("\n")}
        {frozen ? "" : " ▍"}
      </pre>
      <span className={`activity ${frozen ? "frozen" : "live"}`} aria-hidden="true" />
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
