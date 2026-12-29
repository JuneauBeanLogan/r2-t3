import { analyzeOps, boardSummary, changeResearch, researchSummary, type ResearchAction, type ResearchDigest } from "@r2-t3/shared";
import { nextBoardCard, type ResetCard } from "./board.ts";
import {
  appendFileSync, closeSync, existsSync, fstatSync, ftruncateSync,
  mkdirSync, openSync, readSync, statSync,
} from "node:fs";
import { isUtf8 } from "node:buffer";
import { dirname } from "node:path";
import { atomicWrite, decodeImage, encodeImage, retentionPolicy, type JournalImage, type RetentionEnv } from "./journal.ts";
import type { Agent, BoardCard, JournalHealth, LabState, StudioEvent } from "@r2-t3/shared";
import { LabStore, TransitionError } from "./store.ts";
import { newId, nowIso } from "./ids.ts";
import { normalizeEvent } from "./normalize.ts";

interface ResearchRecord {
  type: "research.change";
  id: string;
  at: string;
  action: ResearchAction;
  input?: ResearchDigest;
}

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
  private digests: ResearchDigest[] = [];
  private readonly cards: BoardCard[] = [];
  private readonly evidence: readonly ResetCard[];
  private readonly listeners = new Set<BusListener>();
  private readonly eventListeners = new Set<EventListener>();
  private readonly modeListeners = new Set<ModeListener>();
  private readonly seen = new Set<string>();
  private readonly recent: StudioEvent[] = [];
  private readonly logPath: string | null;

  private readonly retention: ReturnType<typeof retentionPolicy>;
  private readonly reportJournal: boolean;
  private readonly metrics: JournalHealth = {
    bytes: 0, events: 0, compactions: 0, recoveredTails: 0, compactionFailed: false, overBudget: false,
  };
  private oldestWrite?: number;
  private position = 0;

  constructor(options: {
    logPath?: string | null;
    mode?: LabState["mode"];
    retention?: RetentionEnv;
    reportJournal?: boolean;
    inspectOnly?: boolean;
    boardEvidence?: readonly ResetCard[];
  } = {}) {
    this.evidence = structuredClone(options.boardEvidence ?? []);
    this.retention = retentionPolicy(options.retention);
    this.reportJournal = !!options.reportJournal;
    this.store = new LabStore(options.mode);
    this.logPath = options.logPath ?? null;
    if (this.logPath && existsSync(this.logPath)) this.replay(this.logPath, !!options.inspectOnly);
  }

  // Checkpoints count original committed bytes. Snapshot bytes never advance
  // a cursor, even when the replacement is larger than the original file.
  get journalPosition() { return this.position; }

  get journalHealth(): JournalHealth | undefined {
    if (!this.logPath) return undefined;
    return { ...this.metrics, overBudget: this.metrics.bytes > this.retention.maxBytes };
  }

  private maintain(force = false) {
    if (!this.logPath || (!force && !this.metrics.events)) return;
    if (!force && this.metrics.events < this.retention.maxEvents && this.metrics.bytes < this.retention.maxBytes &&
        Date.now() - this.oldestWrite! < this.retention.retentionMs) return;
    try {
      this.rewrite();
    } catch {
      // The append already committed. Keep serving it and retry on the next write.
      this.metrics.compactionFailed = true;
    }
  }

  compact() {
    if (this.metrics.events) this.rewrite();
  }

  private rewrite() {
    if (!this.logPath) return;
    const now = Date.now();
    const cutoff = now - this.retention.retentionMs;
    let limit = Math.min(this.retention.maxEvents, Math.max(
      this.seen.size, this.store.agents.size, this.store.approvals.size, MAX_RECENT,
    ));
    let data: JournalImage;
    let contents: string;
    // History can shrink to zero. Active state and unanswered requests always win.
    do {
      data = {
        retention: this.retention, simulator: this.store.mode === "simulator", logicalBytes: this.position,
        compactions: this.metrics.compactions + 1, compactedAt: new Date(now).toISOString(),
        recoveredTails: this.metrics.recoveredTails,
        seen: limit ? [...this.seen].slice(-limit) : [],
        store: this.store.image(limit, cutoff),
        ...(this.digests.length && { research: this.digests }),
        ...(this.cards.length && { board: this.cards }),
      };
      contents = encodeImage(data);
      if (Buffer.byteLength(contents) <= this.retention.maxBytes || !limit) break;
      limit = Math.floor(limit / 2);
    } while (true);
    const synced = atomicWrite(this.logPath, contents);
    this.loadImage(data);
    this.metrics.bytes = Buffer.byteLength(contents);
    this.metrics.compactionFailed = !synced;
  }

  private loadImage(data: JournalImage) {
    this.store.restore(data.store);
    this.digests = data.research ?? [];
    if (data.board && data.board !== this.cards) this.cards.push(...data.board);
    this.position = data.logicalBytes;
    this.metrics.compactions = data.compactions;
    this.metrics.compactedAt = data.compactedAt;
    this.metrics.recoveredTails = data.recoveredTails;
    this.metrics.events = 0;
    this.oldestWrite = undefined;
    this.seen.clear();
    for (const id of data.seen) this.seen.add(id);
    // Expired SSE cursors resume from the new snapshot.
    this.recent.length = 0;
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

  researchDigests() {
    if (this.store.mode !== "simulator") throw new TransitionError("T3 is read-only");
    return structuredClone(this.digests);
  }

  updateResearch(action: ResearchAction, id = newId("digest"), input: Record<string, unknown> = {}) {
    return this.applyResearch({ action, id, at: nowIso(), type: "research.change" }, input);
  }

  private applyResearch(record: ResearchRecord, input?: Record<string, unknown>) {
    if (this.store.mode !== "simulator") throw new TransitionError("T3 is read-only");
    const { items, digest, card } = changeResearch(this.digests, record.id, record.action, record.at,
      input ?? { ...record.input });
    const pitch = card && nextBoardCard(this.cards, card);
    // Persist a single transition. Replay reconstructs the same pitch under Board Law.
    if (input) this.append({ ...record, ...(record.action === "add" && { input: digest }) });
    this.digests = items;
    if (pitch) this.cards.push(pitch);
    if (input) {
      this.maintain();
      this.refreshView();
    }
    return structuredClone({ digest, card: pitch });
  }

  boardCards() { return structuredClone(this.cards); }

  postBoardCard(input: unknown) {
    if (this.store.mode !== "simulator") throw new TransitionError("T3 is read-only");
    const card = nextBoardCard(this.cards, input, this.evidence);
    this.append({ id: card.id, at: card.at, type: "board.card", card });
    this.cards.push(card);
    this.maintain();
    this.refreshView();
    return structuredClone(card);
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
    let visibilityChanged = false;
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
        visibilityChanged = true;
      }
    } finally {
      // Share a single consistent snapshot across the batch, even when a later
      // append failed and only the first rows were committed.
      this.maintain();
      if (visibilityChanged && !accepted.length) this.refreshView();
      this.announce(accepted);
    }
  }

  private duplicate(event: StudioEvent) {
    // An archived agent can age out before its snapshot ID. A complete
    // listing must still be able to reintroduce the identical row.
    return this.seen.has(event.id) && !(event.type === "agent.state" &&
      event.payload.snapshot && !this.store.agents.has(event.payload.agentId));
  }

  private commit(event: StudioEvent): boolean {
    if (this.duplicate(event)) return false;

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
    state.researchPulse = researchSummary(this.digests);
    if (this.cards.length) state.board = boardSummary(this.cards);
    if (this.logPath && (this.reportJournal || this.metrics.compactions)) state.journal = this.journalHealth;
    if (this.environments) state.environments = structuredClone(this.environments);
    if (state.mode !== "simulator") state.opsTelemetry = analyzeOps(state);
    return state;
  }

  eventsAfter(lastEventId: string | null): StudioEvent[] {
    if (!lastEventId) return [];
    const index = this.recent.findIndex((event) => event.id === lastEventId);
    // Unknown or expired cursors resume from the server's fresh snapshot.
    return index === -1 ? [] : structuredClone(this.recent.slice(index + 1));
  }

  private replay(path: string, inspectOnly: boolean): void {
    const stat = statSync(path);
    this.metrics.bytes = stat.size;
    let badLine = 0;
    let valid = false;
    let needsNewline = false;
    let refreshImage = false;
    for (const { row, number, length, terminated } of journalLines(path)) {
      const line = isUtf8(row) ? row.toString("utf8") : null;
      needsNewline = !terminated;
      if (line !== null && !line.trim()) {
        if (!badLine) this.position += length;
        continue;
      }
      // A second record after a damaged one is interior corruption. Do
      // not rewrite anything until the entire suffix has been checked.
      if (badLine) throw new Error("Invalid Studio Bus journal record at line " + badLine);
      try {
        if (line === null) throw new Error("Invalid UTF-8");
        const record = JSON.parse(line);
        if (number === 1 && record?.type === "studio.snapshot") {
          const image = decodeImage(record, this.store.mode === "simulator");
          this.loadImage(image);
          refreshImage = image.retention.maxEvents > this.retention.maxEvents ||
            image.retention.maxBytes > this.retention.maxBytes ||
            image.retention.retentionMs > this.retention.retentionMs ||
            Date.now() - Date.parse(image.compactedAt) >= this.retention.retentionMs;
        } else {
          if (!record || typeof record !== "object" || !("id" in record) || !("at" in record)) {
            throw new Error("missing journal identity");
          }
          if (record.type === "research.change") {
            this.applyResearch(record);
          } else if (record.type === "board.card") {
            if (this.store.mode !== "simulator") throw new TransitionError("Invalid board journal");
            // The journal contains already committed evidence. Recheck all
            // structural and sequence rules without requiring a live verifier.
            this.cards.push(nextBoardCard(this.cards, record.card, [record.card]));
          } else if (record.type === "thread.visibility") {
            this.store.applyVisibility(record);
          } else {
            const event = normalizeEvent(record);
            if (!this.duplicate(event)) {
              this.store.apply(event);
              this.remember(event);
            }
          }
          this.oldestWrite ??= Number.isSafeInteger(record.writtenAt) ? record.writtenAt : stat.mtimeMs;
          this.metrics.events++;
          this.position += length;
        }
        valid = true;
      } catch (error) {
        if (!valid || error instanceof TransitionError) {
          throw new Error("Invalid Studio Bus journal record at line " + number);
        }
        badLine = number;
      }
    }
    if (!valid && stat.size) throw new Error("Invalid Studio Bus journal record at line 1");
    if (badLine) {
      this.metrics.recoveredTails++;
      if (!inspectOnly) {
        // Commit the recovery and its counter together, including when
        // the valid prefix consists solely of a previous snapshot.
        this.rewrite();
      }
    } else if (!inspectOnly) {
      if (needsNewline) {
        appendFileSync(path, "\n");
        this.metrics.bytes++;
        if (this.metrics.events) this.position++;
      }
      this.maintain(refreshImage);
    }
  }

  private remember(event: StudioEvent): void {
    this.seen.add(event.id);
    this.recent.push(event);
    if (this.recent.length > MAX_RECENT) this.recent.shift();
  }

  private append(event: StudioEvent | ResearchRecord | VisibilityRecord | { id: string; at: string; type: "board.card"; card: BoardCard }): void {
    if (!this.logPath) return;
    mkdirSync(dirname(this.logPath), { recursive: true, mode: 0o700 });
    const fd = openSync(this.logPath, "a", 0o600);
    try {
      const start = fstatSync(fd).size;
      try {
        const writtenAt = Date.now();
        const record = JSON.stringify({ ...event, writtenAt }) + "\n";
        appendFileSync(fd, record);
        const length = Buffer.byteLength(record);
        this.metrics.bytes = start + length;
        this.metrics.events++;
        this.position += length;
        this.oldestWrite ??= writtenAt;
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
  const parts: Buffer[] = [];
  let number = 0;
  try {
    for (;;) {
      const count = readSync(fd, chunk, 0, chunk.length, null);
      if (!count) break;
      const bytes = chunk.subarray(0, count);
      let start = 0;
      for (let end = bytes.indexOf(10); end >= 0; end = bytes.indexOf(10, start)) {
        const last = bytes.subarray(start, end);
        const row = parts.length ? Buffer.concat([...parts, last]) : last;
        parts.length = 0;
        yield { row, number: ++number, length: row.length + 1, terminated: true };
        start = end + 1;
      }
      if (start < count) parts.push(Buffer.from(bytes.subarray(start)));
    }
  } finally {
    closeSync(fd);
  }
  if (parts.length) {
    const tail = Buffer.concat(parts);
    yield { row: tail, number: ++number, length: tail.length, terminated: false };
  }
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
