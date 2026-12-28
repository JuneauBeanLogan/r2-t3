import type { LabState } from "@r2-t3/shared";

export type WhisperAction =
  | { kind: "approval"; text: string }
  | { kind: "takeover"; text: string }
  | { kind: "agent"; agentId: string; text: string }
  | { kind: "burst"; text: string }
  | { kind: "ledger"; text: string }
  | { kind: "stuck"; agentId: string; text: string };

export function missionWhisper(state: LabState, unreviewed = 0, stuckName?: string, stuckId?: string): WhisperAction {
  const pending = state.approvals.filter((item) => item.status === "pending");
  const approval =
    pending.find((item) => item.title.includes("4-stage chain converged")) ?? pending.at(-1);
  if (approval?.title.includes("4-stage chain converged")) {
    return { kind: "approval", text: "4-stage chain converged — tap to ship" };
  }
  if (stuckName && stuckId) {
    return { kind: "stuck", agentId: stuckId, text: `${stuckName} looks stuck — why?` };
  }
  if (unreviewed > 0) {
    return {
      kind: "ledger",
      text: `${unreviewed} decision${unreviewed === 1 ? "" : "s"} landed while you were away — review?`,
    };
  }
  if (approval) {
    const agent = state.agents.find((item) => item.id === approval.agentId);
    const name = agent?.name ?? "The rig";
    return {
      kind: "approval",
      text: `${name} pending approval at the rig`,
    };
  }

  const rig = state.computers.find((computer) => computer.stationId === "computer-rig");
  if (rig?.mode === "paused") {
    return { kind: "takeover", text: "Rig paused" };
  }
  if (rig?.mode === "taken-over") {
    return { kind: "takeover", text: "Taken over — Hand Back available" };
  }

  const waiting = state.agents.find((agent) => agent.status === "waiting");
  if (waiting) {
    return {
      kind: "agent",
      agentId: waiting.id,
      text: `${waiting.name} waiting`,
    };
  }

  const review = state.agents.filter((agent) => agent.stationId === "review-desk" && agent.status === "working");
  if (review.length >= 2) {
    return {
      kind: "agent",
      agentId: review[0]!.id,
      text: `${review[0]!.name} + ${review[1]!.name} at the review desk`,
    };
  }

  return { kind: "burst", text: "Idle · Demo Burst" };
}
