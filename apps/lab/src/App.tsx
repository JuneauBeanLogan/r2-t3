import { useEffect, useMemo, useRef, useState } from "react";
import type { Agent, Approval, ComputerControlAction, LabState, Station } from "@r2-t3/shared";
import {
  controlComputer,
  ingestStudioEvent,
  nudgeAgent,
  publishDebateTurn,
  rebalanceFleet,
  resolveApproval,
  startDemoBurst,
  startMissionChain,
} from "./api.ts";
import { consensusText, debateLines } from "./pairup.ts";
import { missionWhisper } from "./whisper.ts";
import { FAMILY_BADGE, FAMILY_COLOR, KIND_COLOR } from "./avatars.ts";
import { stationTone, useWalkPoses } from "./motion.ts";
import { Sprite } from "./Sprite.tsx";
import { useLab } from "./useLab.ts";
import { CommandSheet } from "./CommandSheet.tsx";
import { BusInspector } from "./BusInspector.tsx";
import { LioraTalk } from "./LioraTalk.tsx";
import { agentsFor, routeDirective, type MissionPresetId } from "./dispatch.ts";
import { labFrame } from "./busFrames.ts";
import { localLab } from "./localLab.ts";
import { isOfflineLab } from "./api.ts";
import { FleetSheet, FleetStrip } from "./FleetStrip.tsx";
import { decisionsFromHistory, type LedgerItem } from "./ledger.ts";
import { LedgerRail } from "./LedgerRail.tsx";
import { diagnoseStuck, stuckAgents } from "./stuck.ts";
import type { LabCitation } from "./askLab.ts";
import { chirp, isAudioOn, setAudioOn } from "./audio.ts";
import type { FleetNode } from "@r2-t3/shared";

type Sheet =
  | { kind: "agent"; agentId: string }
  | { kind: "computer" }
  | { kind: "command" }
  | { kind: "fleet"; nodeId: string }
  | { kind: "stuck"; agentId: string }
  | null;

function pendingApprovals(state: LabState): Approval[] {
  return state.approvals.filter((approval) => approval.status === "pending");
}

function occupant(state: LabState): Agent | undefined {
  const rig = state.computers.find((computer) => computer.stationId === "computer-rig");
  return state.agents.find((agent) => agent.id === rig?.occupantId);
}

export function App() {
  const { state: liveState, error, history, frames, link, offline, pushLocalFrame, startLabeledSimulator } = useLab();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busOpen, setBusOpen] = useState(false);
  const [pulseIds, setPulseIds] = useState<string[]>([]);
  const [audioOn, setAudioOnState] = useState(false);
  const [nudge, setNudge] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [bursting, setBursting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [undoState, setUndoState] = useState<LabState | null>(null);
  const [pairPick, setPairPick] = useState<string[]>([]);
  const [pairing, setPairing] = useState(false);
  const [consensus, setConsensus] = useState<string | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 10>(10);
  const [ledgerFlags, setLedgerFlags] = useState<Record<string, { reviewed?: boolean; reverted?: boolean }>>({});
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const replayState = replayOpen && history[replayIndex] ? history[replayIndex]!.state : null;
  const state = replayState ?? liveState;
  const poses = useWalkPoses(state);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), undoState ? 5000 : 1800);
    return () => window.clearTimeout(timer);
  }, [toast, undoState]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSheet({ kind: "command" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (pulseIds.length === 0) return;
    const timer = window.setTimeout(() => setPulseIds([]), 1400);
    return () => window.clearTimeout(timer);
  }, [pulseIds]);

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
    }, replaySpeed === 10 ? 100 : 1000);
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
        {link === "disconnected" ? (
          <button type="button" onClick={() => startLabeledSimulator()}>
            Start labeled simulator
          </button>
        ) : null}
      </main>
    );
  }

  const approvals = pendingApprovals(state);
  const rig = state.computers.find((computer) => computer.stationId === "computer-rig");
  const rigAgent =
    occupant(state) ?? state.agents.find((agent) => agent.kind === "grok-bot");
  const ledger = decisionsFromHistory(history).map((item) => ({
    ...item,
    reviewed: Boolean(ledgerFlags[item.id]?.reviewed),
    reverted: Boolean(ledgerFlags[item.id]?.reverted),
  }));
  const unreviewed = ledger.filter((item) => !item.reviewed && !item.reverted).length;
  const stuck = stuckAgents(liveState ?? state, history);
  const topStuck = stuck[0];
  const whisper = missionWhisper(liveState ?? state, unreviewed, topStuck?.name, topStuck?.id);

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
    const frame = labFrame("model.debate.converged", `${a.name} + ${b.name} converged`, a.modelFamily, a.id);
    if (offline || isOfflineLab()) localLab.emitFrame(frame);
    else pushLocalFrame(frame);
  }

  async function dispatchText(text: string, channel: "text" | "voice" = "text") {
    if (!liveState || !text.trim()) return;
    const route = routeDirective(text, liveState);
    setPulseIds(route.agentIds);
    const frame = labFrame("mission.dispatch", text.trim(), route.family, route.agentIds[0] ?? null);
    if (offline || isOfflineLab()) localLab.emitFrame(frame);
    else pushLocalFrame(frame);

    if (route.preset === "mission-chain") {
      chirp("dispatch");
      await startMissionChain();
      setToast("4-stage chain running");
      return;
    }
    if (route.preset === "cage-match") {
      await runPair(["duet", "astra"]);
      setToast("Cage-match dispatched");
      return;
    }
    if (route.preset === "pause-takeover") {
      await controlComputer("computer-rig", "pause");
      await controlComputer("computer-rig", "takeover");
      setSheet({ kind: "computer" });
      setToast("Simulated pause · rig taken over");
      return;
    }
    if (route.preset === "quality-gate") {
      for (const agent of agentsFor(route, liveState)) {
        if (offline || isOfflineLab()) localLab.move(agent.id, "review-desk", "Pre-PR quality gate.");
        else {
          await ingestStudioEvent({
            type: "agent.state",
            source: "simulator",
            payload: {
              agentId: agent.id,
              kind: agent.kind,
              modelFamily: agent.modelFamily,
              stationId: "review-desk",
              status: "working",
              speech: "Pre-PR quality gate.",
              task: "Pre-PR quality gate",
            },
          });
        }
      }
      if (!(offline || isOfflineLab())) {
        await ingestStudioEvent({
          type: "thread.milestone",
          source: "simulator",
          payload: {
            source: "pr.watch_wake",
            threadId: "thread:t3-forge",
            projectId: null,
            workflowRunId: null,
            title: "t3.worktree.diff_ready",
            detail: "Pre-PR quality gate: worktree diff ready for review.",
          },
        });
      } else {
        localLab.emitFrame(labFrame("t3.worktree.diff_ready", "Pre-PR worktree diff ready", "openai", "t3-forge"));
      }
      setToast("Quality gate dispatched");
      return;
    }
    if (route.preset === "worktrees") {
      const forge = liveState.agents.find((agent) => agent.id === "t3-forge");
      const neon = liveState.agents.find((agent) => agent.id === "t3-neon");
      if (forge) {
        if (offline || isOfflineLab()) localLab.move(forge.id, "code-bench", "Worktree A online.");
        else await nudgeAgent(forge.id, "Worktree A online.", channel);
      }
      if (neon) {
        if (offline || isOfflineLab()) localLab.move(neon.id, "build-bay", "Worktree B online.");
        else await nudgeAgent(neon.id, "Worktree B online.", channel);
      }
      setToast("Parallel worktrees dispatched");
      return;
    }

    for (const agent of agentsFor(route, liveState)) {
      if (offline || isOfflineLab()) localLab.move(agent.id, route.stationId, text.trim());
      else await nudgeAgent(agent.id, text.trim(), channel);
    }
    setToast(channel === "voice" ? "Liora routed the directive" : "Directive routed");
  }

  return (
    <div className="shell">
      {link === "stale" ? (
        <p className="stale-banner" role="status">
          Live connection lost. Showing the last known floor as stale.
        </p>
      ) : null}

      <header className="topbar">
        <div className="topbar-row">
          <h1>R2-T3 Living Lab</h1>
          <div className="mode-pills">
          <span className={`pill mode-${state.mode}`}>{state.mode.replace("-", " ")}</span>
          <span className="pill">{state.agents.length} agents</span>
          {link !== "simulator" || state.mode !== "simulator" ? (
            <span className={`pill ${link === "stale" || link === "disconnected" ? "warn" : ""}`}>{link}</span>
          ) : null}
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
            {bursting ? "Bursting…" : "Demo Burst · synthetic"}
          </button>
          <button
            type="button"
            className="audio-toggle"
            aria-pressed={audioOn}
            onClick={() => {
              const next = !isAudioOn();
              setAudioOn(next);
              setAudioOnState(next);
            }}
          >
            {audioOn ? "AUDIO: ON" : "AUDIO: OFF"}
          </button>
          <button type="button" className="rig-open" onClick={() => setSheet({ kind: "command" })}>
            ⌘K
          </button>
          <button type="button" className="rig-open" onClick={() => setBusOpen((open) => !open)}>
            Bus
          </button>
          <button type="button" className="rig-open" onClick={() => setSheet({ kind: "computer" })}>
            Open rig
          </button>
          </div>
        </div>
        <p className="origin-stamp">Built in Alaska · 64.8°N</p>
        <p className="unit-line telemetry">UNIT R2-T3 · SECTOR 64.8°N // ALASKA</p>
        <FleetStrip
          fleet={state.fleet ?? []}
          onNode={(node) => setSheet({ kind: "fleet", nodeId: node.id })}
        />
      </header>

      <button
        type="button"
        className="whisper"
        onClick={() => {
          if (whisper.kind === "stuck") setSheet({ kind: "stuck", agentId: whisper.agentId });
          else if (whisper.kind === "ledger") setLedgerOpen(true);
          else if (whisper.kind === "approval" || whisper.kind === "takeover") setSheet({ kind: "computer" });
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
        <span className="synth-badge">SYNTHETIC</span>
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
          {pairing ? "Pairing…" : "Pair Up · scripted"}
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
          While You Were Away
        </button>
        <button type="button" className="replay-pill" onClick={() => setLedgerOpen((open) => !open)}>
          Undo Rail
        </button>
        {offline ? <span className="pill">sample floor</span> : null}
      </div>

      {replayOpen ? (
        <div className="replay-bar">
          <span className="synth-badge">SYNTHETIC</span>
          <button
            type="button"
            onClick={() => {
              setReplayIndex(0);
              setReplaying(true);
              setReplaySpeed(10);
            }}
          >
            {replaying ? "Playing" : "Play 10x"}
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
            aria-label="While You Were Away scrubber"
          />
          <button
            type="button"
            onClick={() => {
              setReplaying(false);
              setReplayOpen(false);
              setReplayIndex(Math.max(0, history.length - 1));
            }}
          >
            Jump to now
          </button>
        </div>
      ) : null}

      {ledgerOpen ? (
        <LedgerRail
          items={ledger}
          onReview={(id) => setLedgerFlags((prev) => ({ ...prev, [id]: { ...prev[id], reviewed: true } }))}
          onRevert={(item: LedgerItem) => {
            if (offline || isOfflineLab()) localLab.restore(item.before);
            setLedgerFlags((prev) => ({ ...prev, [item.id]: { reviewed: true, reverted: true } }));
            setToast("Synthetic revert applied");
          }}
        />
      ) : null}

      {consensus ? (
        <article className="consensus-card">
          <h2>Consensus Upgrade</h2>
          <span className="synth-badge">SYNTHETIC · scripted Pair Up</span>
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
            pulseIds={pulseIds}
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
          synthetic={link !== "live"}
          stuckIds={stuck.map((agent) => agent.id)}
          picked={pairPick}
          onStuck={(agentId) => setSheet({ kind: "stuck", agentId })}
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

      <BusInspector frames={frames} open={busOpen} onToggle={() => setBusOpen((open) => !open)} />

      <footer className="origin-footer">
        <p className="origin-stamp">Built in Alaska · 64.8°N</p>
        <p className="math-stamp">Math: 26.4× modeled, not measured</p>
        <p className="builder-stamp">J Logan K · @JuneauBeanLogan</p>
      </footer>

      <nav className="thumbbar" aria-label="Thumb controls">
        <button
          type="button"
          onClick={() =>
            void run("pause", async () => {
              chirp("click");
              setUndoState(liveState);
              await controlComputer("computer-rig", "pause");
              setToast("Simulated pause");
            })
          }
        >
          <i className="led led-amber" aria-hidden="true" />
          Pause
        </button>
        <button
          type="button"
          onClick={() =>
            void run("takeover", async () => {
              setUndoState(liveState);
              await controlComputer("computer-rig", "takeover");
              setSheet({ kind: "computer" });
              setToast("You have the machine");
            })
          }
        >
          <i className="led led-crimson" aria-hidden="true" />
          Take
        </button>
        <button type="button" onClick={() => setSheet({ kind: "computer" })}>
          <i className="led led-cyan" aria-hidden="true" />
          Nudge
        </button>
        <button type="button" onClick={() => setSheet({ kind: "command" })}>
          <i className="led led-cyan" aria-hidden="true" />
          Liora
        </button>
        <button type="button" onClick={() => setSheet({ kind: "command" })}>
          <i className="led led-cobalt" aria-hidden="true" />
          ⌘K
        </button>
        <button type="button" onClick={() => setBusOpen((open) => !open)}>
          <i className={`led ${busOpen ? "led-cyan" : "led-dim"}`} aria-hidden="true" />
          Bus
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

      {sheet?.kind === "fleet" ? (
        <FleetSheet
          node={
            (state.fleet ?? []).find((node) => node.id === sheet.nodeId) ??
            ({
              id: "zamboni",
              name: "ZAMBONI",
              load: 0,
              cpuHeadroom: 100,
              thermalC: 0,
              worktrees: [],
              quotas: { grok: 0, duet: 0, astra: 0, gemini: 0, muse: 0 },
            } satisfies FleetNode)
          }
          onClose={() => setSheet(null)}
          onShift={() => {
            void run("rebalance", async () => {
              chirp("handoff");
              await rebalanceFleet(sheet.nodeId);
              setToast("Swarm load shifted");
              setSheet(null);
            });
          }}
        />
      ) : null}

      {sheet?.kind === "stuck" ? (
        <StuckSheet
          agent={state.agents.find((agent) => agent.id === sheet.agentId) ?? state.agents[0]!}
          state={state}
          onClose={() => setSheet(null)}
          onApprove={() => {
            const approval = state.approvals.find((item) => item.status === "pending");
            if (approval) void resolveApproval(approval.id, "approve");
            setSheet(null);
          }}
          onNudge={(agentId) => {
            void nudgeAgent(agentId, "Unblock and continue.", "text");
            setSheet(null);
          }}
          onHandoff={(agentId) => {
            const agent = state.agents.find((item) => item.id === agentId);
            if (agent) void publishDebateTurn(agent, "Handed to review for a second family.");
            setSheet(null);
          }}
        />
      ) : null}

      {sheet?.kind === "command" ? (
        <CommandSheet
          state={liveState ?? state}
          ledger={ledger}
          history={history}
          onCitation={(citation: LabCitation) => {
            const index = history.findIndex((frame) => frame.id === citation.historyId || frame.id === citation.id);
            setReplayOpen(true);
            setReplaying(false);
            setReplayIndex(index >= 0 ? index : Math.max(0, history.length - 1));
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
          onPreset={(id: MissionPresetId) => {
            const label =
              id === "cage-match"
                ? "Model Cage-Match: Duet vs Astra"
                : id === "quality-gate"
                  ? "Run Pre-PR Quality Gate"
                  : id === "worktrees"
                    ? "Dispatch Parallel Worktrees"
                    : id === "mission-chain"
                      ? "Run 4-stage Mission Chain"
                      : "Pause Fleet & Take Over";
            void dispatchText(label);
            setSheet(null);
          }}
          onDirective={(text, channel) => {
            void dispatchText(text, channel);
            setSheet(null);
          }}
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
          unreviewed={unreviewed}
          onControl={(action) =>
            run(action, async () => {
              setUndoState(liveState);
              await controlComputer("computer-rig", action);
              setToast(
                action === "pause"
                  ? "Simulated pause"
                  : action === "takeover"
                    ? "You have the machine"
                    : action === "handback"
                      ? "Handed back to Grok Bot"
                      : "Rig resumed",
              );
            })
          }
          onNudge={(channel, text) => {
            const target = rigAgent ?? state.agents.find((agent) => agent.kind === "grok-bot");
            const payload = (text ?? nudge).trim();
            if (!target || !payload) return;
            void run("nudge", async () => {
              await nudgeAgent(target.id, payload, channel);
              setNudge("");
              setToast(channel === "voice" ? "Voice nudge sent" : "Text nudge sent");
            });
          }}
          onDecide={(id, decision) =>
            run(decision, async () => {
              await resolveApproval(id, decision);
              chirp("approve");
              setToast(decision === "approve" ? "Approved" : "Denied");
            })
          }
        />
      ) : null}
      {toast ? (
        <div className="toast" role="status">
          <span>{toast}</span>
          {undoState ? (
            <button
              type="button"
              onClick={() => {
                if (offline || isOfflineLab()) localLab.restore(undoState);
                setUndoState(null);
                setToast("Undo written to the rail");
                setLedgerOpen(true);
              }}
            >
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Floor({
  state,
  poses,
  pulseIds,
  onAgent,
  onStation,
}: {
  state: LabState;
  poses: Record<string, { x: number; y: number; walking: boolean }>;
  pulseIds: string[];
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
      <div className="floor-scan" aria-hidden="true" />
      <svg className="holo-rings" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="46" />
        <circle cx="50" cy="50" r="34" />
        <circle cx="50" cy="50" r="22" />
        <line className="holo-sweep" x1="50" y1="50" x2="50" y2="4" />
      </svg>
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
            className={`pip status-${agent.status} kind-${agent.kind} family-${agent.modelFamily}${pose?.walking ? " walking" : ""}${pulseIds.includes(agent.id) ? " dispatch-pulse" : ""}`}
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
  synthetic,
  stuckIds,
  picked,
  onAgent,
  onStuck,
}: {
  state: LabState;
  synthetic: boolean;
  stuckIds: string[];
  picked: string[];
  onAgent: (agent: Agent) => void;
  onStuck: (agentId: string) => void;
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
              {synthetic ? <span className="synth-badge">SYNTHETIC</span> : null}
              <strong>{agent.name}</strong>
              <span>{agent.role}</span>
              <span className="telemetry">
                {FAMILY_BADGE[agent.modelFamily]} · {agent.status} · {station?.short ?? agent.stationId}
              </span>
              {agent.speech ? <em>{agent.speech}</em> : null}
            </span>
            {stuckIds.includes(agent.id) ? (
              <span
                className="stuck-pip"
                role="button"
                tabIndex={0}
                aria-label={`Why is ${agent.name} stuck?`}
                onClick={(event) => {
                  event.stopPropagation();
                  onStuck(agent.id);
                }}
              />
            ) : null}
          </button>
        );
      })}
    </section>
  );
}

function StuckSheet({
  agent,
  state,
  onClose,
  onApprove,
  onNudge,
  onHandoff,
}: {
  agent: Agent;
  state: LabState;
  onClose: () => void;
  onApprove: () => void;
  onNudge: (agentId: string) => void;
  onHandoff: (agentId: string) => void;
}) {
  const diagnosis = diagnoseStuck(agent, state);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="sheet" role="dialog" aria-labelledby="stuck-sheet-title" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <h2 id="stuck-sheet-title">Why is this stuck?</h2>
            <span className="synth-badge">SYNTHETIC</span>
          </div>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <p>Last action: {diagnosis.lastAction}</p>
        <p>Waiting on: {diagnosis.waitingOn}</p>
        <button
          type="button"
          className="wide amber"
          onClick={() => {
            if (diagnosis.unblock === "approve") onApprove();
            else if (diagnosis.unblock === "nudge") onNudge(agent.id);
            else onHandoff(agent.id);
          }}
        >
          {diagnosis.unblockLabel}
        </button>
      </aside>
    </div>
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
  unreviewed,
  onClose,
  onControl,
  onNudge,
  onDecide,
}: {
  state: LabState;
  rigMode: string;
  agent: Agent | undefined;
  nudge: string;
  setNudge: (value: string) => void;
  busy: string | null;
  error: string | null;
  unreviewed: number;
  onClose: () => void;
  onControl: (action: ComputerControlAction) => void;
  onNudge: (channel: "text" | "voice", text?: string) => void;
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
            <span className="synth-badge">SYNTHETIC</span>
            <p className="role">Computer Control Rig</p>
          </div>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>

        <LivePeek frame={frame} rigMode={rigMode} />

        <ControlDock
          unreviewed={unreviewed}
          busy={busy !== null}
          onControl={onControl}
        />
        {rigMode === "paused" ? (
          <button type="button" className="wide" disabled={busy !== null} onClick={() => onControl("resume")}>
            Resume
          </button>
        ) : null}

        <NudgeChips
          onPick={(text) => {
            setNudge(text);
            onNudge("voice", text);
          }}
        />
        <label className="nudge">
          <span>Mid-task nudge</span>
          <textarea
            value={nudge}
            onChange={(event) => setNudge(event.target.value)}
            placeholder="Redirect without aborting the run"
            rows={2}
          />
        </label>
        <LioraTalk
          onDirective={(text) => {
            setNudge(text);
            onNudge("voice", text);
          }}
        />
        <div className="control-row nudge-row">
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

const DEFAULT_NUDGES = ["slow down", "show me first", "ship it", "ask Astra", "explain like I'm 12"];

function loadNudges(): string[] {
  try {
    const raw = localStorage.getItem("r2t3.nudgeChips");
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : DEFAULT_NUDGES;
  } catch {
    return DEFAULT_NUDGES;
  }
}

function NudgeChips({ onPick }: { onPick: (text: string) => void }) {
  const [chips, setChips] = useState(loadNudges);
  const [editing, setEditing] = useState(false);
  return (
    <div className="nudge-chips">
      <div className="ledger-head">
        <span className="telemetry">Voice nudges</span>
        <span className="synth-badge">SYNTHETIC</span>
        <button type="button" onClick={() => setEditing((value) => !value)}>
          {editing ? "Done" : "Edit"}
        </button>
      </div>
      {chips.map((chip, index) =>
        editing ? (
          <input
            key={`${chip}-${index}`}
            value={chip}
            onChange={(event) => {
              const next = chips.map((item, itemIndex) => (itemIndex === index ? event.target.value : item));
              setChips(next);
              localStorage.setItem("r2t3.nudgeChips", JSON.stringify(next));
            }}
          />
        ) : (
          <button key={chip} type="button" onClick={() => onPick(chip)}>
            {chip}
          </button>
        ),
      )}
    </div>
  );
}

function ControlDock({
  unreviewed,
  busy,
  onControl,
}: {
  unreviewed: number;
  busy: boolean;
  onControl: (action: ComputerControlAction) => void;
}) {
  return (
    <div className="control-dock">
      {unreviewed > 0 ? (
        <p className="away-line">While You Were Away · {unreviewed} unreviewed</p>
      ) : null}
      <div className="control-row">
        <HoldButton label="Pause" disabled={busy} onConfirm={() => onControl("pause")} />
        <HoldButton label="Take Over" hold copper disabled={busy} onConfirm={() => onControl("takeover")} />
        <HoldButton label="Hand Back" disabled={busy} onConfirm={() => onControl("handback")} />
      </div>
    </div>
  );
}

function HoldButton({
  label,
  hold = false,
  copper = false,
  disabled,
  onConfirm,
}: {
  label: string;
  hold?: boolean;
  copper?: boolean;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | null>(null);
  function press() {
    if (disabled) return;
    setHolding(true);
    if (navigator.vibrate) navigator.vibrate(12);
    if (!hold) {
      onConfirm();
      return;
    }
    timer.current = window.setTimeout(() => {
      onConfirm();
      setHolding(false);
    }, 700);
  }
  function release() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  }
  return (
    <button
      type="button"
      className={`${copper ? "copper" : ""} ${holding ? "pressed" : ""} ${hold ? "hold-confirm" : ""}`}
      disabled={disabled}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
    >
      {hold && holding ? "Hold…" : label}
    </button>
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
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [follow, setFollow] = useState(false);
  const [loupe, setLoupe] = useState({ x: 50, y: 40 });
  const frozen = rigMode === "paused" || rigMode === "taken-over";
  const pinch = useRef<number | null>(null);
  const lastTap = useRef(0);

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
      <div className="peek-tools">
        <button type="button" aria-pressed={follow} onClick={() => setFollow((value) => !value)}>
          {follow ? "Follow cursor: on" : "Follow cursor: off"}
        </button>
        <span className="telemetry">{zoom.toFixed(1)}x</span>
      </div>
      <div
        className="peek-stage"
        onDoubleClick={() => setZoom((value) => (value > 1 ? 1 : 2))}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - box.left) / box.width) * 100;
          const y = ((event.clientY - box.top) / box.height) * 100;
          if (follow) setLoupe({ x, y });
          if (zoom > 1 && !follow) {
            setPan({
              x: Math.max(-40, Math.min(40, pan.x + event.movementX)),
              y: Math.max(-40, Math.min(40, pan.y + event.movementY)),
            });
          }
        }}
        onTouchStart={(event) => {
          if (event.touches.length === 2) {
            const [a, b] = [event.touches[0]!, event.touches[1]!];
            pinch.current = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          } else if (Date.now() - lastTap.current < 280) {
            setZoom((value) => (value > 1 ? 1 : 2));
          }
          lastTap.current = Date.now();
        }}
        onTouchMove={(event) => {
          if (event.touches.length !== 2 || pinch.current === null) return;
          const [a, b] = [event.touches[0]!, event.touches[1]!];
          const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          setZoom((value) => Math.max(1, Math.min(3, value * (distance / pinch.current!))));
          pinch.current = distance;
        }}
      >
        <pre style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          {lines.slice(0, visible).join("\n")}
          {frozen ? "" : " ▍"}
        </pre>
        {zoom > 1 ? <i className="loupe" style={{ left: `${loupe.x}%`, top: `${loupe.y}%` }} aria-hidden="true" /> : null}
      </div>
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
    stop?: () => void;
    onresult: ((event: SpeechRecognitionEvent) => void) | null;
  }
  interface SpeechRecognitionEvent {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }
}
