import type { Agent, AgentKind, LabState, StationId } from "@r2-t3/shared";

/** The four bots R2-T3 looks after. Every other agent on the bus is ignored. */
export const BOT_IDS = ["dot", "claude", "grokbot", "muse"] as const;

export type BotId = (typeof BOT_IDS)[number];

/** Places in the office a bot can be. */
export type Zone = "desk" | "table" | "board" | "nook";

export type Mood = "working" | "idle" | "waiting" | "blocked" | "paused" | "away";

interface Profile {
  name: string;
  role: string;
  agentId: string;
  kind: AgentKind;
}

export const PROFILES: Record<BotId, Profile> = {
  dot: { name: "Dot", role: "Plans the work and keeps it moving", agentId: "dot", kind: "dot" },
  claude: { name: "Claude", role: "Reviews, refactors, and writes", agentId: "duet", kind: "duet" },
  grokbot: { name: "Grokbot", role: "Builds, tests, and launches", agentId: "grok-bot", kind: "grok-bot" },
  muse: { name: "Muse", role: "Design, color, and words", agentId: "muse", kind: "muse" },
};

export interface Bot {
  id: BotId;
  name: string;
  role: string;
  mood: Mood;
  zone: Zone;
  /** What the bus says this bot is doing, in full. */
  task: string;
  /** The same thing, short enough for a bubble. */
  label: string;
  speech: string | null;
}

const PLACES: Record<Zone, string> = {
  desk: "at the desk",
  table: "at the war-room table",
  board: "at the whiteboard",
  nook: "in the coffee nook",
};

export function placeName(zone: Zone, task = ""): string {
  if (zone === "nook" && /\b(deploy\w*|servers?)\b/i.test(task)) return "by the servers";
  return PLACES[zone];
}

export function findAgent(state: LabState, id: BotId): Agent | undefined {
  const { agentId, kind } = PROFILES[id];
  const exact =
    state.agents.find((agent) => agent.id === agentId) ?? state.agents.find((agent) => agent.kind === kind);
  if (exact || id !== "claude") return exact;
  // Claude can also arrive as any Anthropic agent. Follow whichever moved last.
  return state.agents
    .filter((agent) => agent.modelFamily === "anthropic")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

export function botForAgent(state: LabState, agentId: string): BotId | null {
  return BOT_IDS.find((id) => findAgent(state, id)?.id === agentId) ?? null;
}

const STATION_ZONE: Record<StationId, Zone> = {
  "code-bench": "desk",
  "computer-rig": "desk",
  "review-desk": "table",
  "build-bay": "nook",
  "slack-radio": "nook",
};

/** The task wins over the station, so "Sketching the API" goes to the whiteboard. */
function zoneFor(id: BotId, agent: Agent): Zone {
  if (agent.status === "idle") return "desk";
  const task = agent.task;
  if (/\b(huddl\w*|stand-?up|war.?room|meeting|kick-?off)\b/i.test(task)) return "table";
  if (/\b(whiteboard|sketch\w*|storyboard\w*|diagram\w*|brainstorm\w*|mapping|plotting)\b/i.test(task)) return "board";
  if (/\b(coffee|tea|espresso|recharg\w*|servers?|deploy\w*)\b/i.test(task)) return "nook";
  if (id === "dot" && agent.stationId === "review-desk") return "board";
  return STATION_ZONE[agent.stationId] ?? "desk";
}

const LABEL_LENGTH = 26;

function shorten(task: string): string {
  const words = task
    .trim()
    .replace(/^please\s+/i, "")
    .replace(/[.!?]+$/, "")
    .split(/\s+/);
  let label = "";
  for (const word of words) {
    const next = label ? `${label} ${word}` : word;
    if (next.length > LABEL_LENGTH) {
      return label ? `${label}…` : `${word.slice(0, LABEL_LENGTH - 1)}…`;
    }
    label = next;
  }
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function moodFor(agent: Agent): Mood {
  switch (agent.status) {
    case "idle":
      return "idle";
    case "waiting":
      return "waiting";
    case "blocked":
      return "blocked";
    case "paused":
    case "taken-over":
      return "paused";
    default:
      return "working";
  }
}

function labelFor(mood: Mood, agent: Agent): string {
  if (agent.status === "taken-over") return "In your hands";
  if (mood === "idle") return "Standing by";
  if (mood === "waiting") return "Needs your OK";
  if (mood === "blocked") return "Blocked";
  if (mood === "paused") return "Paused";
  return shorten(agent.task) || "Working";
}

export function readBot(state: LabState, id: BotId): Bot {
  const { name, role } = PROFILES[id];
  const agent = findAgent(state, id);
  if (!agent) {
    return { id, name, role, mood: "away", zone: "desk", task: "", label: "Not checked in", speech: null };
  }
  const mood = moodFor(agent);
  return {
    id,
    name,
    role,
    mood,
    zone: zoneFor(id, agent),
    task: agent.task.trim(),
    label: labelFor(mood, agent),
    speech: agent.speech,
  };
}

function lowerFirst(text: string): string {
  return /^[A-Z][^A-Z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

/** One plain sentence about where a bot is and what it is doing. */
export function describe(bot: Bot): string {
  const place = placeName(bot.zone, bot.task);
  switch (bot.mood) {
    case "away":
      return `${bot.name} hasn’t checked in on the Studio Bus yet.`;
    case "paused":
      return `${bot.name} is paused.`;
    case "waiting":
      return `${bot.name} is waiting for your OK.`;
    case "blocked":
      return `${bot.name} is blocked${bot.task ? ` on “${bot.task}”` : ""}.`;
    case "idle":
      return `${bot.name} is free right now.`;
    case "working": {
      if (!bot.task) return `${bot.name} is ${place}.`;
      if (/^\w+ing\b/i.test(bot.task)) return `${bot.name} is ${place}, ${lowerFirst(bot.task)}.`;
      if (/\b(run|break)$/i.test(bot.task)) return `${bot.name} is on a ${lowerFirst(bot.task)}.`;
      return `${bot.name} is ${place}, working on “${bot.task}”.`;
    }
  }
}
