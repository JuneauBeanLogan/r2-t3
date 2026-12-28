import type { Agent, LabState } from "@r2-t3/shared";
import type { HistoryFrame } from "./useLab.ts";

export const STUCK_AFTER_MS = 60_000;

export interface StuckDiagnosis {
  agent: Agent;
  lastAction: string;
  waitingOn: string;
  unblock: "approve" | "nudge" | "handoff";
  unblockLabel: string;
}

function statusSince(agent: Agent, history: HistoryFrame[]): number {
  let since = history[0]?.at ?? Date.now();
  for (const frame of history) {
    const current = frame.state.agents.find((item) => item.id === agent.id);
    if (!current || current.status !== agent.status) since = frame.at;
  }
  return since;
}

export function stuckAgents(state: LabState, history: HistoryFrame[], now = Date.now()): Agent[] {
  return state.agents.filter((agent) => {
    const approval = state.approvals.find((item) => item.status === "pending" && item.agentId === agent.id);
    if (approval && now - Date.parse(approval.requestedAt) >= STUCK_AFTER_MS) return true;
    if (agent.status !== "idle" && agent.status !== "blocked" && agent.status !== "waiting") return false;
    return now - statusSince(agent, history) >= STUCK_AFTER_MS;
  });
}

export function diagnoseStuck(agent: Agent, state: LabState): StuckDiagnosis {
  const approval = state.approvals.find((item) => item.status === "pending" && item.agentId === agent.id);
  const lastAction = agent.speech ?? agent.task ?? `${agent.name} has no recent action`;
  if (approval) {
    return {
      agent,
      lastAction,
      waitingOn: approval.title,
      unblock: "approve",
      unblockLabel: "Approve",
    };
  }
  if (agent.status === "blocked" || agent.status === "waiting") {
    return {
      agent,
      lastAction,
      waitingOn: agent.status === "blocked" ? "A blocked hold" : "A human or peer reply",
      unblock: "nudge",
      unblockLabel: "Nudge",
    };
  }
  return {
    agent,
    lastAction,
    waitingOn: "Idle with no assigned next step",
    unblock: "handoff",
    unblockLabel: "Hand to another model family",
  };
}
