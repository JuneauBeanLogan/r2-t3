import type { Agent, LabState, StationId } from "@r2-t3/shared";
import { DEFAULT_FLEET, STATIONS } from "@r2-t3/shared";
import { handoffFrame, labFrame, type BusFrame } from "./busFrames.ts";

type Listener = (state: LabState) => void;
type FrameListener = (frame: BusFrame) => void;

const CAST: Array<Pick<Agent, "id" | "kind" | "modelFamily" | "name" | "role" | "stationId"> & { computer?: boolean }> = [
  { id: "grok-bot", kind: "grok-bot", modelFamily: "xai", name: "Grok Bot", role: "Aerospace · launch checklist", stationId: "computer-rig", computer: true },
  { id: "dot", kind: "dot", modelFamily: "studio", name: "Dot", role: "Bus coordinator · razor grid", stationId: "review-desk" },
  { id: "muse", kind: "muse", modelFamily: "studio", name: "Muse", role: "Social gremlin · infinite scroll", stationId: "code-bench" },
  { id: "duet", kind: "duet", modelFamily: "anthropic", name: "Duet", role: "Claude poet · quiet refactor", stationId: "review-desk" },
  { id: "astra", kind: "astra", modelFamily: "studio", name: "Astra", role: "Chalkboard · quantum notes", stationId: "build-bay" },
  { id: "skydive", kind: "skydive", modelFamily: "studio", name: "Skydive", role: "Rig specialist", stationId: "build-bay" },
  { id: "t3-forge", kind: "t3-thread", modelFamily: "openai", name: "Forge", role: "T3 · Codex", stationId: "code-bench" },
  { id: "t3-neon", kind: "t3-thread", modelFamily: "google", name: "Neon", role: "T3 · Gemini wunderkind", stationId: "build-bay" },
  { id: "slack-radio", kind: "slack-bridge", modelFamily: "squad", name: "Slack Radio", role: "Squad bridge", stationId: "slack-radio" },
];

function now(): string {
  return new Date().toISOString();
}

function seed(): LabState {
  const at = now();
  return {
    mode: "simulator",
    stations: STATIONS,
    agents: CAST.map((member) => ({
      id: member.id,
      kind: member.kind,
      modelFamily: member.modelFamily,
      name: member.name,
      role: member.role,
      stationId: member.stationId,
      status: member.computer ? "working" : "idle",
      task: member.computer ? "On the rig" : "Standing by",
      speech: null,
      threadId: member.kind === "t3-thread" ? `thread:${member.id}` : null,
      computerStationId: member.computer ? "computer-rig" : null,
      updatedAt: at,
    })),
    messages: [
      {
        id: "local_boot",
        agentId: "slack-radio",
        from: "Slack Radio",
        text: "Studio Bus unreachable. Serving sample LabState.",
        at,
      },
    ],
    milestones: [],
    approvals: [],
    fleet: DEFAULT_FLEET.map((node) => ({ ...node, worktrees: [...node.worktrees], quotas: { ...node.quotas } })),
    computers: [
      {
        stationId: "computer-rig",
        occupantId: "grok-bot",
        mode: "running",
        frame: {
          stationId: "computer-rig",
          kind: "terminal",
          title: "grok@range — launch checklist",
          lines: ["chassis seam OK", "telemetry lock OK", "range safety HOLD"],
          capturedAt: at,
        },
        lastNudge: null,
        updatedAt: at,
      },
    ],
    updatedAt: at,
  };
}

export class LocalLab {
  state = seed();
  private listeners = new Set<Listener>();
  private frameListeners = new Set<FrameListener>();
  private timer: number | null = null;
  private step = 0;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  subscribeFrames(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  emitFrame(frame: BusFrame): void {
    for (const listener of this.frameListeners) listener(frame);
  }

  start(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => this.tick(), 3200);
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  snapshot(): LabState {
    return this.state;
  }

  restore(state: LabState): void {
    this.state = { ...state, updatedAt: now() };
    for (const listener of this.listeners) listener(this.state);
  }

  private emit(): void {
    this.state = { ...this.state, updatedAt: now() };
    for (const listener of this.listeners) listener(this.state);
  }

  private tick(): void {
    const agent = this.state.agents[this.step % this.state.agents.length]!;
    if (agent.status === "waiting" || agent.status === "blocked") {
      this.step += 1;
      return;
    }
    const stations: StationId[] = ["code-bench", "review-desk", "build-bay", "computer-rig", "slack-radio"];
    const stationId = agent.computerStationId ? "computer-rig" : stations[this.step % stations.length]!;
    const speech = `${agent.name} checking in from the floor.`;
    this.move(agent.id, stationId, speech);
    this.step += 1;
  }

  move(agentId: string, stationId: StationId, speech: string): void {
    const at = now();
    const previous = this.state.agents.find((agent) => agent.id === agentId);
    this.state.agents = this.state.agents.map((agent) =>
      agent.id === agentId
        ? { ...agent, stationId, status: "working", speech, task: speech, updatedAt: at }
        : agent,
    );
    if (previous && previous.stationId !== stationId) {
      this.emitFrame(handoffFrame(agentId, previous.stationId, stationId, previous.modelFamily));
    }
    this.emitFrame(
      labFrame("agent.state", `${agentId} → ${stationId} · working`, previous?.modelFamily ?? "bus", agentId),
    );
    const agent = this.state.agents.find((item) => item.id === agentId);
    this.state.messages = [
      ...this.state.messages,
      { id: `local_${at}`, agentId, from: agent?.name ?? agentId, text: speech, at },
    ].slice(-40);
    this.emitFrame(labFrame("agent.message", speech, agent?.modelFamily ?? "bus", agentId));
    this.emit();
  }

  burst(): void {
    this.move("duet", "review-desk", "Warm clay feet / a haiku compiles clean.");
    window.setTimeout(() => this.move("astra", "build-bay", "ψ on the board. Orbit locked."), 1200);
    window.setTimeout(() => this.move("t3-neon", "code-bench", "Wait, what is it building?"), 2400);
    window.setTimeout(() => this.requestApproval(), 4000);
  }

  requestApproval(): void {
    const at = now();
    this.state.approvals = [
      ...this.state.approvals.filter((item) => item.status === "pending"),
      {
        id: `appr_local_${at}`,
        agentId: "grok-bot",
        stationId: "computer-rig",
        title: "Authorize device on the sharing page",
        detail: "Sample floor: Grok Bot needs a human to approve the pairing click.",
        command: "click #authorize-device",
        status: "pending",
        requestedAt: at,
        resolvedAt: null,
      },
    ];
    this.state.agents = this.state.agents.map((agent) =>
      agent.id === "grok-bot" ? { ...agent, status: "waiting", speech: "Need a human on 2FA.", updatedAt: at } : agent,
    );
    this.emitFrame(labFrame("approval.requested", "Authorize device on the sharing page", "xai", "grok-bot"));
    this.emit();
  }

  resolve(approvalId: string, decision: "approve" | "deny"): void {
    const at = now();
    this.state.approvals = this.state.approvals.map((item) =>
      item.id === approvalId
        ? { ...item, status: decision === "approve" ? "approved" : "denied", resolvedAt: at }
        : item,
    );
    this.emitFrame(labFrame("approval.resolved", `${approvalId} ${decision}`, "bus"));
    this.emit();
  }

  control(action: "pause" | "takeover" | "handback" | "resume"): void {
    const rig = this.state.computers[0];
    if (!rig) return;
    if (action === "pause") rig.mode = "paused";
    if (action === "resume" || action === "handback") rig.mode = "running";
    if (action === "takeover") rig.mode = "taken-over";
    rig.updatedAt = now();
    this.emitFrame(
      labFrame(
        action === "takeover" ? "computer.takeover.requested" : "computer.control",
        `${action} computer-rig`,
        "xai",
        "grok-bot",
      ),
    );
    this.emit();
  }

  nudge(agentId: string, text: string): void {
    this.move(agentId, this.state.agents.find((agent) => agent.id === agentId)?.stationId ?? "computer-rig", text);
  }

  rebalance(fromNodeId: string): void {
    const fleet = (this.state.fleet ?? []).map((node) => ({
      ...node,
      worktrees: [...node.worktrees],
      quotas: { ...node.quotas },
    }));
    const source = fleet.find((node) => node.id === fromNodeId);
    const target = [...fleet].sort((a, b) => a.load - b.load).find((node) => node.id !== fromNodeId);
    if (!source || !target) return;
    const donor =
      source.load > 12
        ? source
        : [...fleet].sort((a, b) => b.load - a.load).find((node) => node.id !== source.id && node.load > 12) ?? source;
    const receiver = donor.id === source.id ? [...fleet].sort((a, b) => a.load - b.load).find((node) => node.id !== donor.id) : source;
    if (!receiver) return;
    const shift = Math.min(18, Math.max(0, donor.load - 8));
    donor.load = Math.max(8, donor.load - shift);
    donor.cpuHeadroom = 100 - donor.load;
    receiver.load = Math.min(92, receiver.load + shift);
    receiver.cpuHeadroom = 100 - receiver.load;
    if (donor.worktrees.length > 1) {
      const moved = donor.worktrees.pop();
      if (moved) receiver.worktrees.push(moved);
    }
    this.state.fleet = fleet;
    this.emitFrame(
      labFrame("fleet.rebalanced", `${donor.name} → ${receiver.name} · ${donor.load}/${receiver.load}`, "bus"),
    );
    this.emit();
  }

  async chain(): Promise<void> {
    this.move("grok-bot", "computer-rig", "Scaffold welded. Chassis is square.");
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    this.move("duet", "review-desk", "Duet holds the quiet schema.");
    this.move("astra", "review-desk", "Astra: keep the operator, drop the flourish.");
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    this.move("t3-neon", "build-bay", "Edge-case audit passed. The inexplicable bit held.");
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    this.requestApproval();
    const pending = [...this.state.approvals].reverse().find((item) => item.status === "pending");
    if (pending) {
      pending.title = "4-stage chain converged — tap to ship";
      pending.detail = "Grok Bot, Duet, Astra, and Neon finished the relay. One thumb ships it.";
      pending.command = "ship mission-chain";
    }
    this.emit();
  }
}

export const localLab = new LocalLab();
