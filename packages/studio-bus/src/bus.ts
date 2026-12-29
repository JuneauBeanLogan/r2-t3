import {
  appendFileSync, closeSync, existsSync, fstatSync, ftruncateSync,
  mkdirSync, openSync, readSync, truncateSync,
} from "node:fs";
import { dirname } from "node:path";
import type { Agent, LabState, StudioEvent } from "@r2-t3/shared";
import { LabStore, TransitionError } from "./store.ts";
import { newId, nowIso } from "./ids.ts";
import { normalizeEvent } from "./normalize.ts";

export type BusListener = (event: StudioEvent, state: LabState) => void;
type EventListener = (event: StudioEvent, getSnapshot: () => LabState) => void;
type ModeListener = (state: LabState) => void;

const MAX_RECENT = 500;

// Journal-only metadata. Archiving a listed thread is not a T3 milestone.
interface VisibilityRecord {
  id: string;
  at: string;
  type: "thread.visibility";
  hide: string[];
  show: string[];
}

export class StudioBus {
  readonly store: LabStore;
  environments?: LabState["environments"];
  private readonly listeners = new Set<BusListener>();
  private readonly eventListeners = new Set<EventListener>();
  private readonly modeListeners = new Set<ModeListener>();
  private readonly seen = new Set<string>();
  private readonly recent: StudioEvent[] = [];
  private readonly logPath: string | null;

  constructor(options: { logPath?: string | null; mode?: LabState["mode"] } = {}) {
    this.store = new LabStore(options.mode);
    this.logPath = options.logPath ?? null;
    if (this.logPath && existsSync(this.logPath)) this.replay(this.logPath);
  }

  subscribe(listener: BusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribeEvent(listener: EventListener): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  subscribeMode(listener: ModeListener): () => void {
    this.modeListeners.add(listener);
    return () => this.modeListeners.delete(listener);
  }

  setMode(mode: LabState["mode"]): void {
    if (mode === this.store.mode) return;
    if (mode === "simulator" || this.store.mode === "simulator") {
      throw new TransitionError("switching between simulator and T3 requires a separate bus");
    }
    this.store.mode = mode;
    this.refreshView();
  }

  refreshView(): void {
    if (this.modeListeners.size) notify(this.modeListeners, this.snapshot());
  }

  publish(input: unknown): StudioEvent {
    const event = normalizeEvent(input);
    this.publishEvents([event]);
    return event;
  }

  publishBatch(inputs: readonly unknown[]): void {
    this.publishEvents(inputs.map(normalizeEvent));
  }

  /** Only a complete, validated list of active T3 threads may hide absent rows. */
  reconcileThreads(snapshot: readonly StudioEvent<"agent.state">[], environmentId?: string): void {
    if (this.store.mode === "simulator") throw new TransitionError("T3 is not configured");
    this.publishEvents(snapshot.map(normalizeEvent), true, environmentId);
  }

  private publishEvents(events: StudioEvent[], complete = false, environmentId?: string): void {
    const rows = new Map<string, StudioEvent<"agent.state">>();
    for (const event of events) {
      if (!complete && !(event.type === "agent.state" && event.payload.snapshot)) continue;
      if (
        event.type !== "agent.state" || event.source !== "t3-adapter" ||
        (complete && event.payload.environmentId !== environmentId) ||
        event.payload.kind !== "t3-thread" || !event.payload.threadId || rows.has(event.payload.agentId)
      ) {
        throw new TransitionError("invalid or duplicate T3 thread snapshot row");
      }
      event.payload.snapshot = true;
      rows.set(event.payload.agentId, event);
    }

    const accepted: StudioEvent[] = [];
    try {
      for (const event of events) {
        if (this.commit(event)) accepted.push(event);
      }
      if (!complete && !rows.size) return;
      // A missed input_resolved can leave a card pending across reconnect.
      // Close it only on newer evidence and never guess the user's decision.
      for (const approval of this.store.approvals.values()) {
        const row = rows.get(approval.agentId);
        if (
          !row || approval.status !== "pending" || row.payload.status === "waiting" ||
          Date.parse(row.at) <= Date.parse(approval.requestedAt) ||
          this.store.agents.get(approval.agentId)?.updatedAt !== row.at
        ) continue;
        const resolution = normalizeEvent({
          type: "approval.resolved",
          source: "t3-adapter",
          at: row.at,
          payload: { approvalId: approval.id, resolution: "neutral", actor: "t3-list" },
        });
        if (this.commit(resolution)) accepted.push(resolution);
      }
      const visibility = this.store.visibilityChanges(rows, complete, environmentId);
      if (visibility) {
        this.append({ id: newId("visibility"), at: nowIso(), type: "thread.visibility", ...visibility });
        this.store.applyVisibility(visibility);
        if (!accepted.length) this.refreshView();
      }
    } finally {
      // Share a single consistent snapshot across the batch, even when a later
      // append failed and only the first rows were committed.
      this.announce(accepted);
    }
  }

  private commit(event: StudioEvent): boolean {
    if (this.seen.has(event.id)) return false;

    // Reject illegal transitions before appending. If the write fails, the same
    // id can be retried without exposing a state that cannot be replayed.
    this.store.apply(event, () => this.append(event));
    // Listeners and the publishing caller may retain or mutate the event.
    this.remember(structuredClone(event));
    return true;
  }

  private announce(events: StudioEvent[]): void {
    let state: LabState | undefined;
    const getSnapshot = () => (state ??= this.snapshot());
    for (const event of events) {
      notify(this.eventListeners, event, getSnapshot);
      if (this.listeners.size) notify(this.listeners, event, getSnapshot());
    }
  }

  nudge(agentId: string, text: string, channel: "text" | "voice" = "text"): Agent {
    this.publish({
      type: "agent.message",
      source: "studio-bus",
      payload: { agentId, nudge: { text, channel } },
    });
    return { ...this.store.agents.get(agentId)! };
  }

  snapshot(): LabState {
    const state = this.store.snapshot();
    if (this.environments) state.environments = structuredClone(this.environments);
    return state;
  }

  eventsAfter(lastEventId: string | null): StudioEvent[] {
    if (!lastEventId) return [];
    const index = this.recent.findIndex((event) => event.id === lastEventId);
    // Unknown or expired cursors resume from the server's fresh snapshot.
    return index === -1 ? [] : structuredClone(this.recent.slice(index + 1));
  }

  private replay(path: string): void {
    for (const { line, number, tailOffset } of journalLines(path)) {
      if (line.trim()) {
        try {
          const record: unknown = JSON.parse(line);
          if (!record || typeof record !== "object" || !("id" in record) || !("at" in record)) {
            throw new Error("missing journal identity");
          }
          if ("type" in record && record.type === "thread.visibility" && "show" in record && "hide" in record) {
            this.store.applyVisibility(record);
          } else {
            const event = normalizeEvent(record);
            if (!this.seen.has(event.id)) {
              this.store.apply(event);
              this.remember(event);
            }
          }
        } catch (error) {
          // A process can stop partway through the last append. Never discard
          // a complete record or skip a broken transition in the middle.
          const prefix = '{"id":';
          if (tailOffset !== undefined && error instanceof SyntaxError &&
              (line.startsWith(prefix) || prefix.startsWith(line))) {
            truncateSync(path, tailOffset);
            return;
          }
          throw new Error(`Invalid Studio Bus journal record at line ${number}`);
        }
      }
      if (tailOffset !== undefined) appendFileSync(path, "\n");
    }
  }

  private remember(event: StudioEvent): void {
    this.seen.add(event.id);
    this.recent.push(event);
    if (this.recent.length > MAX_RECENT) this.recent.shift();
  }

  private append(event: StudioEvent | VisibilityRecord): void {
    if (!this.logPath) return;
    mkdirSync(dirname(this.logPath), { recursive: true, mode: 0o700 });
    const fd = openSync(this.logPath, "a", 0o600);
    try {
      const start = fstatSync(fd).size;
      try {
        appendFileSync(fd, `${JSON.stringify(event)}\n`);
      } catch (error) {
        // A short write must not run into the next retry's JSON.
        ftruncateSync(fd, start);
        throw error;
      }
    } finally {
      closeSync(fd);
    }
  }
}

// Scan by byte offset so UTF-8 sequences spanning reads and repair offsets
// remain exact without loading an entire long-running session into memory.
function* journalLines(path: string) {
  const fd = openSync(path, "r");
  const chunk = Buffer.allocUnsafe(64 * 1024);
  let tail = Buffer.alloc(0);
  let offset = 0;
  let number = 0;
  try {
    for (;;) {
      const count = readSync(fd, chunk);
      if (!count) break;
      const bytes = tail.length ? Buffer.concat([tail, chunk.subarray(0, count)]) : chunk.subarray(0, count);
      let start = 0;
      for (let end = bytes.indexOf(10); end >= 0; end = bytes.indexOf(10, start)) {
        yield { line: bytes.toString("utf8", start, end), number: ++number, tailOffset: undefined };
        start = end + 1;
      }
      offset += start;
      tail = Buffer.from(bytes.subarray(start));
    }
  } finally {
    closeSync(fd);
  }
  if (tail.length) yield { line: tail.toString("utf8"), number: ++number, tailOffset: offset };
}

// Subscribers run after commit. A broken stream must not cause a producer to
// retry an accepted event or prevent delivery to other clients.
function notify<T extends unknown[]>(listeners: Set<(...args: T) => void>, ...args: T): void {
  for (const listener of listeners) {
    try {
      listener(...args);
    } catch {
      console.error("Studio Bus subscriber failed");
    }
  }
}

export { TransitionError };
