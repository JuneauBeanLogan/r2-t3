import type { LabState, StudioEvent } from "@r2-t3/shared";
import { LabStore, TransitionError } from "./store.ts";
import { normalizeEvent } from "./normalize.ts";

export type BusListener = (event: StudioEvent, state: LabState) => void;

export class StudioBus {
  readonly store = new LabStore();
  private listeners = new Set<BusListener>();

  subscribe(listener: BusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(input: unknown): StudioEvent {
    const event = normalizeEvent(input);
    this.store.apply(event);
    const state = this.store.snapshot();
    for (const listener of this.listeners) listener(event, state);
    return event;
  }

  snapshot(): LabState {
    return this.store.snapshot();
  }
}

export { TransitionError };
