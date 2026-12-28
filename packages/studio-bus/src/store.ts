import {
  DEFAULT_FLEET,
  STATIONS,
  type Agent,
  type AgentKind,
  type AgentMessage,
  type Approval,
  type ComputerControlAction,
  type ComputerRig,
  type FleetNode,
  type LabState,
  type ModelFamily,
  type StationId,
  type StudioEvent,
  type ThreadMilestone,
} from "@r2-t3/shared";
import { nowIso } from "./ids.ts";

export class TransitionError extends Error {
  readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = "TransitionError";
  }
}

const MAX_FEED = 80;

export function defaultFamily(kind: AgentKind): ModelFamily {
  switch (kind) {
    case "grok-bot":
      return "xai";
    case "duet":
      return "anthropic";
    case "astra":
      return "studio";
    case "t3-thread":
      return "openai";
    case "slack-bridge":
      return "squad";
    default:
      return "studio";
  }
}

function emptyComputer(stationId: StationId): ComputerRig {
  return {
    stationId,
    occupantId: null,
    mode: "idle",
    frame: null,
    lastNudge: null,
    updatedAt: nowIso(),
  };
}

export class LabStore {
  mode: LabState["mode"] = "simulator";
  agents = new Map<string, Agent>();
  messages: AgentMessage[] = [];
  milestones: ThreadMilestone[] = [];
  approvals = new Map<string, Approval>();
  computers = new Map<StationId, ComputerRig>([["computer-rig", emptyComputer("computer-rig")]]);
  fleet: FleetNode[] = DEFAULT_FLEET.map((node) => ({ ...node, worktrees: [...node.worktrees], quotas: { ...node.quotas } }));
  updatedAt = nowIso();

  snapshot(): LabState {
    return {
      mode: this.mode,
      stations: STATIONS,
      agents: [...this.agents.values()],
      messages: this.messages.slice(-MAX_FEED),
      milestones: this.milestones.slice(-MAX_FEED),
      approvals: [...this.approvals.values()],
      computers: [...this.computers.values()],
      fleet: this.fleet.map((node) => ({ ...node, worktrees: [...node.worktrees], quotas: { ...node.quotas } })),
      updatedAt: this.updatedAt,
    };
  }

  apply(event: StudioEvent): void {
    this.updatedAt = event.at;
    switch (event.type) {
      case "agent.state": {
        const p = event.payload;
        const prev = this.agents.get(p.agentId);
        const next: Agent = {
          id: p.agentId,
          kind: p.kind,
          modelFamily: p.modelFamily ?? prev?.modelFamily ?? defaultFamily(p.kind),
          name: p.name ?? prev?.name ?? p.agentId,
          role: p.role ?? prev?.role ?? p.kind,
          stationId: p.stationId,
          status: p.status,
          task: p.task ?? prev?.task ?? "",
          speech: p.speech === undefined ? (prev?.speech ?? null) : p.speech,
          threadId: p.threadId === undefined ? (prev?.threadId ?? null) : p.threadId,
          computerStationId:
            p.computerStationId === undefined ? (prev?.computerStationId ?? null) : p.computerStationId,
          updatedAt: event.at,
        };
        this.agents.set(p.agentId, next);
        if (next.computerStationId) {
          const rig = this.computers.get(next.computerStationId) ?? emptyComputer(next.computerStationId);
          const current = rig.occupantId ? this.agents.get(rig.occupantId) : undefined;
          const canTakeSeat =
            !rig.occupantId ||
            rig.occupantId === next.id ||
            next.kind === "grok-bot" ||
            current?.kind !== "grok-bot";
          if (canTakeSeat) rig.occupantId = next.id;
          if (rig.mode === "idle") rig.mode = "running";
          rig.updatedAt = event.at;
          this.computers.set(next.computerStationId, rig);
        }
        break;
      }
      case "agent.message": {
        const p = event.payload;
        this.messages.push({
          id: event.id,
          agentId: p.agentId,
          from: p.from,
          text: p.text,
          at: event.at,
        });
        if (this.messages.length > MAX_FEED) this.messages.shift();
        const agent = this.agents.get(p.agentId);
        if (agent) {
          agent.speech = p.text;
          agent.status = agent.status === "idle" ? "talking" : agent.status;
          agent.updatedAt = event.at;
        }
        break;
      }
      case "thread.milestone": {
        const p = event.payload;
        this.milestones.push({
          id: event.id,
          source: p.source,
          threadId: p.threadId,
          projectId: p.projectId,
          workflowRunId: p.workflowRunId,
          title: p.title,
          detail: p.detail,
          at: event.at,
        });
        if (this.milestones.length > MAX_FEED) this.milestones.shift();
        break;
      }
      case "approval.requested": {
        const p = event.payload;
        this.approvals.set(p.approvalId, {
          id: p.approvalId,
          agentId: p.agentId,
          stationId: p.stationId,
          title: p.title,
          detail: p.detail,
          command: p.command,
          status: "pending",
          requestedAt: event.at,
          resolvedAt: null,
        });
        const agent = this.agents.get(p.agentId);
        if (agent) {
          agent.status = "waiting";
          agent.speech = p.title;
          agent.updatedAt = event.at;
        }
        break;
      }
      case "approval.resolved": {
        const p = event.payload;
        const approval = this.approvals.get(p.approvalId);
        if (!approval) {
          break;
        }
        if (approval.status !== "pending") {
          break;
        }
        const resolution = p.resolution ?? (p.decision === "approve" ? "approved" : "denied");
        approval.status =
          resolution === "approved"
            ? "approved"
            : resolution === "denied"
              ? "denied"
              : resolution === "expired"
                ? "expired"
                : resolution === "cancelled"
                  ? "cancelled"
                  : "neutral";
        approval.resolvedAt = event.at;
        const agent = this.agents.get(approval.agentId);
        if (agent) {
          agent.status = resolution === "approved" ? "working" : resolution === "denied" ? "blocked" : "idle";
          agent.speech =
            resolution === "approved"
              ? "Approved. Continuing."
              : resolution === "denied"
                ? "Denied. Holding."
                : `Resolved as ${resolution}.`;
          agent.updatedAt = event.at;
        }
        break;
      }
      case "computer.frame": {
        const p = event.payload;
        const rig = this.computers.get(p.stationId) ?? emptyComputer(p.stationId);
        rig.frame = {
          stationId: p.stationId,
          kind: p.kind,
          title: p.title,
          lines: p.lines,
          capturedAt: event.at,
        };
        rig.updatedAt = event.at;
        this.computers.set(p.stationId, rig);
        break;
      }
      case "computer.control": {
        this.applyControl(event.payload.stationId, event.payload.action, event.at, event.payload.agentId);
        break;
      }
      case "fleet.rebalanced": {
        this.fleet = this.fleet.map((node) => {
          const load = event.payload.loads[node.id];
          if (typeof load !== "number") return node;
          return {
            ...node,
            load,
            cpuHeadroom: Math.max(0, 100 - load),
          };
        });
        break;
      }
    }
  }

  applyControl(
    stationId: StationId,
    action: ComputerControlAction,
    at: string,
    agentId?: string,
  ): ComputerRig {
    const rig = this.computers.get(stationId) ?? emptyComputer(stationId);
    const occupant = agentId ?? rig.occupantId;
    const agent = occupant ? this.agents.get(occupant) : undefined;

    const fail = (message: string): never => {
      throw new TransitionError(message);
    };

    switch (action) {
      case "pause":
        if (rig.mode !== "running") fail(`cannot pause from ${rig.mode}`);
        rig.mode = "paused";
        if (agent) agent.status = "paused";
        break;
      case "resume":
        if (rig.mode !== "paused") fail(`cannot resume from ${rig.mode}`);
        rig.mode = "running";
        if (agent) agent.status = "working";
        break;
      case "takeover":
        if (rig.mode !== "running" && rig.mode !== "paused") fail(`cannot take over from ${rig.mode}`);
        rig.mode = "taken-over";
        if (agent) agent.status = "taken-over";
        break;
      case "handback":
        if (rig.mode !== "taken-over") fail(`cannot hand back from ${rig.mode}`);
        rig.mode = "running";
        if (agent) agent.status = "working";
        break;
    }

    if (agent) {
      agent.speech =
        action === "pause"
          ? "Paused."
          : action === "takeover"
            ? "You have the machine."
            : action === "handback"
              ? "Handed back. Resuming."
              : "Resuming.";
      agent.updatedAt = at;
    }
    rig.updatedAt = at;
    this.computers.set(stationId, rig);
    return rig;
  }

  nudge(agentId: string, text: string, at: string): Agent {
    const agent = this.agents.get(agentId);
    if (!agent) throw new TransitionError(`unknown agent ${agentId}`);
    agent.speech = text;
    agent.task = text;
    agent.status = agent.status === "taken-over" ? "taken-over" : "working";
    agent.updatedAt = at;
    if (agent.computerStationId) {
      const rig = this.computers.get(agent.computerStationId);
      if (rig) {
        rig.lastNudge = text;
        rig.updatedAt = at;
      }
    }
    this.messages.push({
      id: `nudge_${at}`,
      agentId,
      from: "operator",
      text: `Nudge: ${text}`,
      at,
    });
    this.updatedAt = at;
    return agent;
  }
}
