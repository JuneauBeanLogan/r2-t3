import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { LabState, StudioEvent } from "@r2-t3/shared";
import { LabStore, TransitionError } from "./store.ts";
import { normalizeEvent } from "./normalize.ts";

export type BusListener = (event: StudioEvent, state: LabState) => void;

export class StudioBus {
  readonly store = new LabStore();
  private listeners = new Set<BusListener>();
  private seen = new Set<string>();
  private recent: StudioEvent[] = [];
  private logPath: string | null;

  constructor(options: { logPath?: string | null } = {}) {
    this.logPath = options.logPath === undefined ? null : options.logPath;
    if (this.logPath) this.replay();
  }

  subscribe(listener: BusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(input: unknown): StudioEvent {
    const event = normalizeEvent(input);
    if (this.seen.has(event.id)) {
      return event;
    }
    this.store.apply(event);
    this.seen.add(event.id);
    this.remember(event);
    this.append(event);
    const state = this.store.snapshot();
    for (const listener of this.listeners) listener(event, state);
    return event;
  }

  snapshot(): LabState {
    return this.store.snapshot();
  }

  eventsAfter(lastEventId: string | null): StudioEvent[] {
    if (!lastEventId) return [];
    const index = this.recent.findIndex((event) => event.id === lastEventId);
    if (index < 0) return [...this.recent];
    return this.recent.slice(index + 1);
  }

  private replay(): void {
    if (!this.logPath || !existsSync(this.logPath)) return;
    const lines = readFileSync(this.logPath, "utf8").split("\n").filter(Boolean);
    for (const line of lines) {
      const event = normalizeEvent(JSON.parse(line) as unknown);
      if (this.seen.has(event.id)) continue;
      this.store.apply(event);
      this.seen.add(event.id);
      this.remember(event);
    }
  }

  private remember(event: StudioEvent): void {
    this.recent.push(event);
    if (this.recent.length > 500) this.recent.shift();
  }

  private append(event: StudioEvent): void {
    if (!this.logPath) return;
    mkdirSync(dirname(this.logPath), { recursive: true });
    appendFileSync(this.logPath, `${JSON.stringify(event)}\n`);
  }
}

export { TransitionError };
