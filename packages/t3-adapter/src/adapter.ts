import { createHash } from "node:crypto";
import type { StudioEvent } from "@r2-t3/shared";
import { mapOccurrence, mapThreadSnapshot } from "./map.ts";
import { T3McpClient } from "./mcp.ts";
import { hasText, T3_MILESTONE_TYPES, type McpEventOccurrence, type T3MilestoneType } from "./types.ts";

export type AdapterCursors = Partial<Record<T3MilestoneType, string>>;

export interface AdapterOptions {
  mcpUrl: string;
  token?: string;
  environmentId?: string;
  signal?: AbortSignal;
  initialCursors?: AdapterCursors;
  onCursors?: (cursors: AdapterCursors) => void;
  onGap?: (names: T3MilestoneType[]) => void;
  /** Opt-in, in-memory display only. Never write these titles to the event journal. */
  onThreadTitles?: (titles: ReadonlyMap<string, string>, complete: boolean) => void;
  onEvents: (events: StudioEvent[]) => void;
  /** Replaces onEvents for complete lists of active threads, including empty lists. */
  onSnapshot?: (rows: StudioEvent<"agent.state">[]) => void;
  onFailure?: (summary: string) => void;
  onStatus: (status: "live" | "degraded" | "stale") => void;
}

export interface AdapterHandle {
  probe: () => Promise<boolean>;
  stop: () => void;
}

export function environmentIdFromUrl(mcpUrl: string): string {
  try {
    const url = new URL(mcpUrl);
    const identity = url.origin + url.pathname.replace(/\/+$/, "");
    return createHash("sha256").update(identity).digest("hex").slice(0, 24);
  } catch {
    // The request will fail closed. Don't expose a malformed URL in logs.
    return "unconfigured";
  }
}

// Each event name has its own cursor. At the same instant, present input
// requests before their resolutions and a final run outcome after both.
function order(item: McpEventOccurrence): number {
  if (item.name === "thread.run_settled" || item.name === "workflow.run_ended") return 4;
  if (item.name === "workflow.run_paused") return 3;
  if (item.name.endsWith(".input_resolved")) return 2;
  if (item.name.endsWith(".needs_input")) return 1;
  return 0;
}

export function startAdapter(options: AdapterOptions): AdapterHandle {
  const environmentId = options.environmentId?.trim() || environmentIdFromUrl(options.mcpUrl);
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
  const client = new T3McpClient({ mcpUrl: options.mcpUrl, token: options.token, signal });
  let cursors: AdapterCursors = {};
  for (const name of T3_MILESTONE_TYPES) {
    const initial = options.initialCursors?.[name];
    if (hasText(initial)) cursors[name] = initial;
  }
  let names: T3MilestoneType[] = [];
  let discoverAt = 0;
  let timer: NodeJS.Timeout | undefined;
  let active: Promise<boolean> | undefined;
  let failures = 0;
  let wasLive = false;
  let checkOnExit: string[] = [];

  async function drain(name: T3MilestoneType) {
    let cursor = cursors[name] ?? null;
    let truncated = false;
    const events: McpEventOccurrence[] = [];
    // T3 retains 1,000 milestones. Limit each stream to a buffer's worth
    // per pass so a busy stream cannot starve the others.
    for (let pageNumber = 1; ; pageNumber++) {
      const page = await client.poll(name, cursor);
      truncated ||= page.truncated;
      events.push(...page.events);
      cursor = page.cursor;
      // A truncated page still contains every matching event T3 retained.
      // Drain it and reconcile below, never jump to a fresh null cursor.
      if (!page.hasMore || pageNumber === 10) {
        return { name, events, cursor, truncated, delay: page.hasMore ? 0 : page.nextPollMs };
      }
    }
  }

  async function reconcile(liveOnly: boolean): Promise<void> {
    const { threads, complete, sparse } = await client.threadSnapshot({
      liveOnly,
      includeTitles: Boolean(options.onThreadTitles),
    });
    if (signal.aborted) return;
    const authoritative = complete && !sparse;
    // A queued turn can be cancelled before it starts, and background work
    // can finish after the turn settles. Neither requires a new milestone.
    if (liveOnly && checkOnExit.length) {
      const listed = new Set(threads.map((row) => row.threadId));
      if (checkOnExit.some((id) => !listed.has(id))) return reconcile(false);
    }
    const titles = new Map<string, string>();
    const next: string[] = [];
    const snapshot = threads.map((row) => {
      const [event] = mapThreadSnapshot(row, environmentId);
      if (!event) throw new Error("Invalid T3 thread snapshot");
      if (hasText(row.threadId) && (row.status === "queued" || row.status === "preparing" ||
          row.status === "starting" || (row.status === "waiting" && event.payload.status === "working"))) {
        next.push(row.threadId);
      }
      // Missing titles in an incremental result clear previously displayed names.
      if (options.onThreadTitles && (!authoritative || hasText(row.title))) {
        titles.set(event.payload.agentId, hasText(row.title) ? row.title : "");
      }
      return event;
    });
    options.onThreadTitles?.(titles, authoritative);
    if (authoritative && options.onSnapshot) options.onSnapshot(snapshot);
    else if (snapshot.length) options.onEvents(snapshot);
    if (!liveOnly && !complete) throw new Error("Incomplete T3 thread list");
    checkOnExit = next;
  }

  async function tick(): Promise<boolean> {
    let delay: number;
    let failure = "Event discovery failed";
    try {
      const refresh = failures > 0 || Date.now() >= discoverAt;
      if (refresh) {
        names = await client.listEvents();
        discoverAt = Date.now() + 5 * 60_000;
      }
      failure = "Event polling failed";
      const results = await Promise.allSettled(names.map(drain));
      if (signal.aborted) return false;
      const pages = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
      const gaps = pages.filter((page) => page.truncated).map((page) => page.name);
      if (gaps.length) options.onGap?.(gaps);
      const occurrences = pages.flatMap((page) => page.events);
      occurrences.sort((a, b) =>
        Date.parse(a.data.occurredAt) - Date.parse(b.data.occurredAt) || order(a) - order(b)
      );
      if (occurrences.length) {
        options.onEvents(occurrences.flatMap((item) => mapOccurrence(item, { environmentId })));
      }
      // Never checkpoint an event before the bus has accepted it. Preserve
      // other cursors if discovery changes or one of the polls failed.
      if (pages.some((page) => page.cursor !== cursors[page.name])) {
        const next = { ...cursors };
        for (const page of pages) next[page.name] = page.cursor;
        options.onCursors?.({ ...next });
        cursors = next;
      }
      if (pages.length !== names.length) throw new Error("Incomplete T3 poll");

      // There is no thread.run_started milestone. Ask for live statuses
      // between full scans so starting a turn is visible without rereading
      // the entire history every poll.
      failure = "Thread reconciliation failed";
      await reconcile(!refresh && gaps.length === 0);
      if (signal.aborted) return false;

      failures = 0;
      wasLive = true;
      options.onStatus("live");
      delay = Math.min(2_147_483_647, Math.max(1_000, ...pages.map((page) => page.delay)));
    } catch {
      if (signal.aborted) return false;
      // Never log URLs, bearer tokens, remote error messages or response data.
      options.onFailure?.(failure);
      options.onStatus(wasLive ? "stale" : "degraded");
      delay = Math.min(60_000, 2_500 * 2 ** failures);
      failures += 1;
    }
    if (!signal.aborted) timer = setTimeout(() => void probe(), delay);
    return failures === 0;
  }

  function probe(): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false);
    if (!active) {
      clearTimeout(timer);
      active = tick().finally(() => { active = undefined; });
    }
    return active;
  }

  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  void probe();
  return { probe, stop: () => controller.abort() };
}
