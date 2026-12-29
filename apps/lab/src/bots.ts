import type { Agent, AgentKind, LabState, OfficeFamily, ModelLine, StationId } from "@r2-t3/shared";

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

/** What people call each bot, typed or as the microphone hears it. Regex source, for use with a trailing word break. */
export const SPOKEN: Record<BotId, string> = {
  dot: "dot",
  claude: String.raw`claude?(?:\s+duet)?|clawd|duet`,
  // The half-typed "grokb" counts too, so nobody flickers while a name is being finished.
  grokbot: String.raw`grok(?:[\s-]?b(?:ot?)?)?|egg[\s-]?bot`,
  muse: "muse",
};

const MENTION = BOT_IDS.map((id) => [id, new RegExp(String.raw`\b(?:${SPOKEN[id]})\b`, "i")] as const);

/** The bots a piece of text names, in office order. */
export function mentions(text: string): BotId[] {
  return MENTION.filter(([, pattern]) => pattern.test(text)).map(([id]) => id);
}

export interface Bot {
  id: BotId;
  /** For monitored threads the id chooses a seat, never a model. */
  family?: OfficeFamily;
  threadLook?: ModelLine | "generic";
  name: string;
  role: string;
  mood: Mood;
  zone: Zone;
  /** What the bus says this bot is doing. */
  task: string;
  /** Anything the order said beyond its first line, such as the goal it serves. */
  brief: string[];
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
  if (state.mode !== "simulator") return undefined;
  const matches = state.agents.filter((agent) => agent.id === agentId);
  return matches.length === 1 && matches[0]?.kind === kind ? matches[0] : undefined;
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
  "studio-board": "board",
};

/** The task wins over the station, so "Sketching the API" goes to the whiteboard. */
function zoneFor(id: BotId, agent: Agent, task: string): Zone {
  if (agent.status === "idle") return "desk";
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

export function taskDetails(text: string) {
  const [task = "", ...brief] = text.split("\n").flatMap((line) => line.trim() || []);
  return { task, brief, label: shorten(task) || "Working" };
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

function labelFor(mood: Mood, agent: Agent, taskLabel: string): string {
  if (agent.status === "taken-over") return "In your hands";
  if (mood === "idle") return "Standing by";
  if (mood === "waiting") return "Needs your OK";
  if (mood === "blocked") return "Blocked";
  if (mood === "paused") return "Paused";
  return taskLabel;
}

export function readBot(state: LabState, id: BotId): Bot {
  const { name, role } = PROFILES[id];
  const agent = findAgent(state, id);
  if (!agent) {
    return { id, name, role, mood: "away", zone: "desk", task: "", brief: [], label: "Not checked in", speech: null };
  }
  const mood = moodFor(agent);
  const { task, brief, label } = taskDetails(agent.task);
  return {
    id,
    name,
    role,
    mood,
    zone: zoneFor(id, agent, task),
    task,
    brief,
    label: labelFor(mood, agent, label),
    // The bus repeats an order back as speech. That is not the bot talking.
    speech: agent.speech === agent.task ? task : agent.speech,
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
