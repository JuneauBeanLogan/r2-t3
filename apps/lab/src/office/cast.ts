import { officeFamily } from "@r2-t3/shared";
import { sourceName } from "./environment.ts";
import type { Agent, LabState } from "@r2-t3/shared";
import { BOT_IDS, type Bot, type Mood, type Zone } from "../bots.ts";
import { selectedLine } from "./model.ts";

export interface ThreadActor {
  bot: Bot;
  agent: Agent;
}

function presentation(agent: Agent, pending: boolean): { priority: number; mood: Mood; label: string } {
  if (pending && !agent.threadId && agent.status === "paused") {
    return { priority: 0, mood: "paused", label: "Paused · Needs input" };
  }
  if (pending || agent.status === "waiting") {
    return { priority: 0, mood: "waiting", label: pending && agent.threadId ? "Needs approval" : "Needs input" };
  }
  switch (agent.status) {
    case "blocked": return { priority: 1, mood: "blocked", label: "Blocked" };
    case "paused":
    case "taken-over": return { priority: 2, mood: "paused", label: "Paused" };
    case "working":
    case "talking": return { priority: 3, mood: "working", label: "Running" };
    case "idle": return { priority: 4, mood: "idle", label: "Idle" };
  }
}

/** The words a thread's row uses for it, seated or not. */
export const threadLabel = (agent: Agent, pending: boolean) => presentation(agent, pending).label;

/** Characters are visual slots. A slot never determines a thread's identity or provider. */
export function castThreads(state: LabState, previous: readonly ThreadActor[] = [], follow?: string | null): ThreadActor[] {
  const pending = new Set(state.approvals
    .filter((request) => request.status === "pending" && request.agentId !== "redacted")
    .map((request) => request.agentId));
  const previousSlots = new Map(previous.map(({ agent, bot }) => [agent.id, bot.id]));
  const threads = new Map<string, Agent>();
  for (const agent of state.agents) {
    if (agent.kind === "t3-thread") threads.set(agent.id, agent);
  }
  const selected = [...threads.values()]
    .map((agent) => ({
      agent,
      slot: previousSlots.get(agent.id),
      updated: Date.parse(agent.updatedAt) || 0,
      ...presentation(agent, pending.has(agent.id)),
    }))
    .sort((a, b) =>
      Number(b.agent.id === follow) - Number(a.agent.id === follow) ||
      a.priority - b.priority || b.updated - a.updated || Number(!!b.slot) - Number(!!a.slot))
    .slice(0, BOT_IDS.length);

  // Reserve returning actors first so a new urgent request cannot steal their slots.
  const available = BOT_IDS.filter((id) => !selected.some((item) => item.slot === id));
  // The board and nook are close together on phones. Keep the back wall clear
  // around one figure, with room for four at the table or their own desks.
  let backWallFree = true;
  return selected.map(({ agent, slot, mood, label }) => {
    const id = slot ?? available.shift()!;
    let zone: Zone = mood === "waiting" || mood === "blocked" ? "table" : "desk";
    if (backWallFree && (mood === "blocked" || mood === "idle")) {
      zone = mood === "blocked" ? "board" : "nook";
      backWallFree = false;
    }
    const role = agent.threadId ? "T3 thread" : "T3 workflow";
    return {
      agent,
      bot: {
        id, family: officeFamily(agent.modelFamily), threadLook: selectedLine(agent) ?? "generic", name: sourceName(state, agent.environmentId, agent.name || role)!,
        role, zone, mood, label, task: label, brief: [], speech: null,
      },
    };
  });
}
