import type { Agent, FleetQuotas, LabState } from "@r2-t3/shared";
import { BOT_IDS, botForAgent, findAgent, PROFILES, readBot, type Bot, type Mood } from "../bots.ts";
import type { Link } from "../connection.ts";
import { castThreads, threadLabel, type ThreadActor } from "../office/cast.ts";
import { hostLabel } from "../office/environment.ts";
import { selectedModel } from "../office/model.ts";
import { journalWarnings } from "../office/Triage.tsx";
import type { HostSample } from "./host.ts";

export type Source = "SIM" | "LIVE" | "STALE" | "HOST" | "NOT REPORTED";

/** A value and where it came from. A missing value has no other source to claim. */
export type Reading<T> = { source: Exclude<Source, "NOT REPORTED">; value: T } | { source: "NOT REPORTED"; value: null };

function reading<T>(source: Exclude<Source, "NOT REPORTED">, value: T | null | undefined): Reading<T> {
  return value == null ? { source: "NOT REPORTED", value: null } : { source, value };
}

export type AlertKind = "link" | "blocked" | "journal" | "request" | "host" | "history";
export interface Alert {
  kind: AlertKind;
  text: string;
  /** A record that stays on file. It is listed, and never counted or colored. */
  notice?: true;
}

export interface CrewRow {
  id: string;
  name: string;
  state: Mood;
  status: string;
  task: string;
  model: string;
  /** The last change on record. No source reports when a task began. */
  updatedAt: string | null;
}

export interface Tally { working: number; waiting: number; blocked: number; paused: number; idle: number; away: number }

export interface Card { stage: string; owner: string; hop: number }
export interface Board {
  cards: number;
  latest: Card | null;
  /** Only the few most recent cards are kept, so "none" is limited to those. */
  decision: Card | null;
  seen: number;
  projects: number;
  reviewPending: number;
}

export interface Machine {
  name: string;
  load: number | null;
  headroom: number | null;
  thermalC: number | null;
  worktrees: string[];
}
export interface Quotas { machines: string[]; rows: { label: string; levels: (number | null)[] }[] }

export interface HudModel {
  feed: Exclude<Source, "HOST" | "NOT REPORTED">;
  updatedAt: string;
  kind: "crew" | "threads";
  alerts: Alert[];
  /** How many alerts still call for something. Notices are left out. */
  count: number;
  /** Coral when something is broken, amber when it is only waiting. */
  tone: "clear" | "waiting" | "blocked";
  tally: Tally;
  total: number;
  crew: CrewRow[];
  approvals: { depth: number; oldestAt: string | null; next: { title: string; who: string } | null };
  board: Reading<Board>;
  fleet: Reading<Machine[]>;
  quotas: Reading<Quotas>;
  host: Reading<HostSample>;
  /** Asked for, and present in no source this app reads. */
  absent: string[];
}

export const ABSENT = ["Tokens", "Cost", "CI", "PR", "Merge gate"];

const QUOTAS: Record<keyof FleetQuotas, string> = { grok: "Grok", duet: "Duet", astra: "Astra", gemini: "Gemini", muse: "Muse" };
const STAGE: Record<string, string> = {
  pitch: "Pitch", squad_call: "Squad formed", critique: "Critique", receipt: "Receipt", decision: "Decision",
};
const URGENCY: AlertKind[] = ["link", "blocked", "journal", "request", "host", "history"];
const BROKEN: AlertKind[] = ["link", "blocked", "journal"];

const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
const level = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : null;

export function feedSource(state: Pick<LabState, "mode" | "environments">, link: Link): HudModel["feed"] {
  // A dropped bus freezes the last snapshot, whatever produced it.
  if (link === "reconnecting") return "STALE";
  if (state.mode === "simulator") return "SIM";
  // The bus stays live while any one host does, and keeps the others' last threads in the same totals.
  const whole = (state.environments ?? []).every((host) => host.status === "live");
  return link === "live" && state.mode === "t3-live" && whole ? "LIVE" : "STALE";
}

/** The same reading of a thread as Activity and Threads: a request outranks whatever status it reports. */
function stateOf(agent: Agent, pending: boolean): Mood {
  if (pending) return "waiting";
  switch (agent.status) {
    case "waiting": return "waiting";
    case "blocked": return "blocked";
    case "paused": return agent.kind === "t3-thread" && !agent.threadId ? "waiting" : "paused";
    case "taken-over": return "paused";
    case "idle": return "idle";
    default: return "working";
  }
}

function modelName(agent: Agent | undefined): string {
  if (!agent) return "";
  return selectedModel(agent) ?? title(agent.modelFamily);
}

interface Extra {
  host?: HostSample | null;
  /** The bots as the room draws them. A running project recasts what they are doing. */
  bots?: Bot[];
  /** The threads seated in the room, so the list and the desks agree. */
  cast?: ThreadActor[];
}

/** Everything the heads-up display shows, derived from one snapshot. It reads and never writes. */
export function hudModel(state: LabState, link: Link, { host, bots, cast }: Extra = {}): HudModel {
  const feed = feedSource(state, link);
  const simulated = state.mode === "simulator";
  const kind = cast || !simulated ? "threads" : "crew";
  const requests = state.approvals.filter((request) => request.status === "pending" && request.agentId !== "redacted");
  const pending = new Set(requests.map((request) => request.agentId));
  const seated = kind === "threads" ? cast ?? castThreads(state) : [];

  const crew: CrewRow[] = kind === "threads"
    ? seated.map(({ agent, bot }) => ({
        id: agent.id, name: bot.name, state: stateOf(agent, pending.has(agent.id)), status: bot.label,
        task: agent.task, model: modelName(agent), updatedAt: agent.updatedAt,
      }))
    : BOT_IDS.map((id) => {
        const agent = findAgent(state, id);
        const recorded = readBot(state, id);
        const bot = bots?.find((item) => item.id === id) ?? recorded;
        const waiting = !!agent && pending.has(agent.id);
        return {
          id, name: bot.name, state: waiting ? "waiting" : bot.mood,
          status: waiting ? "Needs your OK" : bot.mood === "working" ? "Working" : bot.label,
          task: bot.task, model: modelName(agent),
          // The record's time says nothing about a scene playing over it.
          updatedAt: agent && bot.task === recorded.task ? agent.updatedAt : null,
        };
      });

  // Threads are counted in full. Only four of them have a desk.
  const threads = state.agents.filter((agent) => agent.kind === "t3-thread");
  const names = new Map(crew.map((row) => [row.id, row.name]));
  const who = (id: string) => {
    const bot = botForAgent(state, id);
    return names.get(id) ?? (bot ? PROFILES[bot].name : state.agents.find((agent) => agent.id === id)?.name) ?? "An unlisted agent";
  };
  // An alert asks for the same thing its row does.
  const asks = (label: string) => label.includes("input") ? "needs input" : "needs approval";
  const unseated = kind === "threads" ? "needs approval" : "needs your OK";
  const subjects = kind === "threads"
    ? threads.map((agent) => ({
        id: agent.id, name: who(agent.id), state: stateOf(agent, pending.has(agent.id)),
        ask: asks(threadLabel(agent, pending.has(agent.id))),
      }))
    : crew.map((row) => ({
        id: findAgent(state, row.id as (typeof BOT_IDS)[number])?.id ?? row.id, name: row.name, state: row.state,
        ask: "needs your OK",
      }));
  const known = new Set(subjects.map((subject) => subject.id));
  for (const id of pending) if (!known.has(id)) subjects.push({ id, name: who(id), state: "waiting", ask: unseated });

  const tally: Tally = { working: 0, waiting: 0, blocked: 0, paused: 0, idle: 0, away: 0 };
  for (const subject of subjects) tally[subject.state]++;

  const alerts: Alert[] = subjects.flatMap(({ name, state: mood, ask }): Alert[] =>
    mood === "blocked" ? [{ kind: "blocked", text: name + " is blocked" }]
      : mood === "waiting" ? [{ kind: "request", text: name + " " + ask }] : []);
  const hosts = state.environments ?? [];
  if (link === "reconnecting") alerts.push({ kind: "link", text: "Studio Bus is reconnecting" });
  // An unhealthy host already explains why the whole feed is degraded.
  else if (state.mode === "t3-degraded" && !hosts.some((item) => item.status !== "live")) {
    alerts.push({ kind: "link", text: "T3 Code has not synced" });
  }
  for (const item of hosts) {
    if (item.status !== "live") alerts.push({ kind: "host", text: `${hostLabel(item, hosts)} is ${item.status}` });
    if (item.historyGapAt) alerts.push({ kind: "history", text: hostLabel(item, hosts) + " has a gap in its history", notice: true });
  }
  // The bus repeats the newest host gap on the snapshot itself.
  if (state.historyGapAt && !hosts.some((item) => item.historyGapAt)) {
    alerts.push({ kind: "history", text: "Event history has a gap", notice: true });
  }
  for (const warning of journalWarnings(state.journal)) {
    // A repaired tail stays on the books for good. A full or failing journal can still be fixed.
    const repaired = warning.startsWith("Journal recovered");
    alerts.push({ kind: "journal", text: warning.split(". ")[0]!.replace(/\.$/, ""), ...(repaired && { notice: true }) });
  }
  alerts.sort((a, b) => Number(!!a.notice) - Number(!!b.notice) || URGENCY.indexOf(a.kind) - URGENCY.indexOf(b.kind));
  const actionable = alerts.filter((alert) => !alert.notice);

  const queue = requests.map((request) => ({ request, at: Date.parse(request.requestedAt) }))
    .sort((a, b) => (Number.isFinite(a.at) ? a.at : Infinity) - (Number.isFinite(b.at) ? b.at : Infinity) || 0);
  const oldest = queue[0];

  const card = (item?: { stage: string; owner: string; hop: number }): Card | null =>
    item ? { stage: STAGE[item.stage] ?? "Card", owner: title(item.owner), hop: item.hop } : null;
  const wall = state.board ?? (simulated ? { count: 0, projects: [], recent: [] } : undefined);

  // T3 reports no machine figures, and the simulator's must never pass for them.
  const nodes = simulated && state.fleet.length ? state.fleet : undefined;

  return {
    feed, updatedAt: state.updatedAt, kind, alerts, count: actionable.length, tally, crew,
    total: kind === "threads" ? threads.length : crew.length,
    tone: !actionable.length ? "clear" : actionable.some((alert) => BROKEN.includes(alert.kind)) ? "blocked" : "waiting",
    approvals: {
      depth: requests.length,
      oldestAt: oldest && Number.isFinite(oldest.at) ? oldest.request.requestedAt : null,
      next: oldest ? { title: oldest.request.title, who: who(oldest.request.agentId) } : null,
    },
    board: reading(feed, wall && {
      cards: wall.count, seen: wall.recent.length, projects: wall.projects.length,
      latest: card(wall.recent[0]), decision: card(wall.recent.find((item) => item.stage === "decision")),
      reviewPending: wall.projects.filter((project) => !project.reviewed).length,
    }),
    fleet: reading("SIM", nodes?.map((node) => ({
      name: title(node.name), load: level(node.load), headroom: level(node.cpuHeadroom),
      thermalC: typeof node.thermalC === "number" && Number.isFinite(node.thermalC) ? Math.round(node.thermalC) : null,
      worktrees: Array.isArray(node.worktrees) ? node.worktrees : [],
    }))),
    quotas: reading("SIM", nodes && {
      machines: nodes.map((node) => title(node.name)),
      rows: (Object.keys(QUOTAS) as (keyof FleetQuotas)[])
        .map((key) => ({ label: QUOTAS[key], levels: nodes.map((node) => level(node.quotas?.[key])) })),
    }),
    host: reading("HOST", host),
    absent: ABSENT,
  };
}

export const NONE = "—";

/** Time since a recorded moment. A clock slightly ahead of this one reads as zero. */
export function since(at: string | null, now: number): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(at ?? "")) / 1000));
  if (!Number.isFinite(seconds)) return NONE;
  if (seconds < 60) return seconds + "s";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m";
  if (seconds < 86_400) return Math.floor(seconds / 3600) + "h";
  return Math.floor(seconds / 86_400) + "d";
}

export function uptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor(seconds % 86_400 / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export function gigabytes(bytes: number): string {
  const size = bytes / 1024 ** 3;
  return size < 100 ? size.toFixed(1) : String(Math.round(size));
}
