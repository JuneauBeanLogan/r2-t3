import type { LabState, ModelFamily, StudioEvent } from "@r2-t3/shared";

export type BusFrameType =
  | StudioEvent["type"]
  | "agent.handoff"
  | "model.debate.converged"
  | "computer.takeover.requested"
  | "t3.worktree.diff_ready"
  | "mission.dispatch";

export interface BusFrame {
  seq: number;
  at: string;
  atMs: number;
  type: BusFrameType;
  sourceType: StudioEvent["type"] | "lab";
  family: ModelFamily | "bus";
  agentId: string | null;
  summary: string;
}

let seq = 0;

export function nextSeq(): number {
  seq += 1;
  return seq;
}

export function resetSeq(value = 0): void {
  seq = value;
}

export function frameFromEvent(event: StudioEvent, state: LabState): BusFrame {
  const projected = projectType(event);
  return {
    seq: nextSeq(),
    at: event.at,
    atMs: Date.parse(event.at) || Date.now(),
    type: projected,
    sourceType: event.type,
    family: familyForEvent(event, state),
    agentId: agentIdForEvent(event),
    summary: summarize(event, projected),
  };
}

export function labFrame(
  type: BusFrameType,
  summary: string,
  family: ModelFamily | "bus" = "bus",
  agentId: string | null = null,
): BusFrame {
  const atMs = Date.now();
  return {
    seq: nextSeq(),
    at: new Date(atMs).toISOString(),
    atMs,
    type,
    sourceType: "lab",
    family,
    agentId,
    summary,
  };
}

function projectType(event: StudioEvent): BusFrameType {
  if (event.type === "computer.control" && event.payload.action === "takeover") {
    return "computer.takeover.requested";
  }
  if (event.type === "thread.milestone") {
    const haystack = `${event.payload.source} ${event.payload.title} ${event.payload.detail}`.toLowerCase();
    if (haystack.includes("diff") || haystack.includes("worktree")) return "t3.worktree.diff_ready";
  }
  if (event.type === "agent.state" && event.payload.task === "Pair-up debate" && event.payload.status === "talking") {
    return "agent.state";
  }
  return event.type;
}

function familyForEvent(event: StudioEvent, state: LabState): ModelFamily | "bus" {
  const agentId = agentIdForEvent(event);
  const agent = agentId ? state.agents.find((item) => item.id === agentId) : undefined;
  if (agent) return agent.modelFamily;
  if (event.type === "agent.state" && event.payload.modelFamily) return event.payload.modelFamily;
  return "bus";
}

function agentIdForEvent(event: StudioEvent): string | null {
  if ("agentId" in event.payload && typeof event.payload.agentId === "string") return event.payload.agentId;
  return null;
}

function summarize(event: StudioEvent, projected: BusFrameType): string {
  if (projected === "computer.takeover.requested") return "computer.takeover.requested";
  if (projected === "t3.worktree.diff_ready" && event.type === "thread.milestone") return event.payload.title;
  if (event.type === "agent.message") return event.payload.text;
  if (event.type === "agent.state") return `${event.payload.agentId} → ${event.payload.stationId} · ${event.payload.status}`;
  if (event.type === "thread.milestone") return event.payload.title;
  if (event.type === "approval.requested") return event.payload.title;
  if (event.type === "approval.resolved") return `${event.payload.approvalId} ${event.payload.decision}`;
  if (event.type === "computer.control") return `${event.payload.action} ${event.payload.stationId}`;
  if (event.type === "computer.frame") return event.payload.title;
  return projected;
}

export function handoffFrame(agentId: string, from: string, to: string, family: ModelFamily): BusFrame {
  return labFrame("agent.handoff", `${agentId} ${from} → ${to}`, family, agentId);
}
