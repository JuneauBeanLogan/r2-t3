import type { LabState } from "@r2-t3/shared";

export type WhisperAction =
  | { kind: "approval"; text: string }
  | { kind: "takeover"; text: string }
  | { kind: "agent"; agentId: string; text: string }
  | { kind: "burst"; text: string };

export function missionWhisper(state: LabState): WhisperAction {
  const approval = state.approvals.find((item) => item.status === "pending");
  if (approval) {
    const agent = state.agents.find((item) => item.id === approval.agentId);
    const name = agent?.name ?? "The rig";
    return {
      kind: "approval",
      text: `${name} waiting at the rig — tap to approve`,
    };
  }

  const rig = state.computers.find((computer) => computer.stationId === "computer-rig");
  if (rig?.mode === "paused") {
    return { kind: "takeover", text: "Rig is paused — tap to Take Over" };
  }
  if (rig?.mode === "taken-over") {
    return { kind: "takeover", text: "You have the machine — tap to Hand Back" };
  }

  const waiting = state.agents.find((agent) => agent.status === "waiting");
  if (waiting) {
    return {
      kind: "agent",
      agentId: waiting.id,
      text: `${waiting.name} is waiting — tap to open`,
    };
  }

  const review = state.agents.filter((agent) => agent.stationId === "review-desk" && agent.status === "working");
  if (review.length >= 2) {
    return {
      kind: "agent",
      agentId: review[0]!.id,
      text: `${review[0]!.name} + ${review[1]!.name} converged — tap to inspect`,
    };
  }

  return { kind: "burst", text: "Floor is quiet — tap Demo Burst" };
}
