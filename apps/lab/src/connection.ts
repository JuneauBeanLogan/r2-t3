import type { LabState, StudioEvent } from "@r2-t3/shared";
import { fetchState, subscribeBus } from "./api.ts";

export type Link = "live" | "reconnecting" | "local";
export interface Feed {
  state: LabState;
  link: Link;
}

interface ConnectionHandlers {
  update: (feed: Feed, event?: StudioEvent) => void;
  unavailable: () => void;
}

/** Hold the last snapshot during an outage. Never start a simulator as a retry. */
export function connectBus({ update, unavailable }: ConnectionHandlers) {
  let last: LabState | undefined;
  let disposed = false;
  let streaming = false;
  let request: AbortController | undefined;
  let stop: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;

  function schedule(delay: number, run: () => void) {
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  }

  function markStale() {
    if (!streaming || !last) return false;
    streaming = false;
    update({ state: last, link: "reconnecting" });
    return true;
  }

  function disconnect() {
    stop?.();
    stop = undefined;
    markStale();
  }

  function retry() {
    if (disposed) return;
    disconnect();
    if (!last) unavailable();
    schedule(Math.min(30_000, 1_000 * 2 ** attempt++), connect);
  }

  function onDrop(closed: boolean) {
    if (closed) return retry();
    // Allow one grace period for native Last-Event-ID recovery. Repeated
    // errors or heartbeats without a valid snapshot must not extend it.
    if (markStale()) schedule(10_000, retry);
  }

  function onHeartbeat() {
    // The bus emits a heartbeat every 15 seconds. A half-open connection
    // after a laptop sleeps may never produce an EventSource error.
    if (streaming) schedule(45_000, retry);
  }

  // A different bus may take over the same port. Require a reload to switch
  // between T3 and the simulator, even if the fresh state comes from REST.
  function switchedMode(state: LabState) {
    return last && (last.mode === "simulator") !== (state.mode === "simulator");
  }

  function onState(state: LabState, event?: StudioEvent) {
    if (switchedMode(state)) return retry();
    last = state;
    streaming = true;
    attempt = 0;
    onHeartbeat();
    update({ state, link: "live" }, event);
  }

  async function connect() {
    if (disposed || request) return;
    disconnect();
    // AbortSignal.any isn't available on older iPhones.
    const controller = new AbortController();
    request = controller;
    schedule(5_000, () => controller.abort());
    try {
      const state = await fetchState(controller.signal);
      if (disposed) return;
      if (switchedMode(state)) return retry();
      last = state;
      update({ state, link: "reconnecting" });
      schedule(10_000, retry);
      stop = subscribeBus({ onState, onHeartbeat, onDrop }, state.mode !== "simulator");
    } catch {
      retry();
    } finally {
      request = undefined;
    }
  }

  const wake = () => {
    if (document.visibilityState === "visible") void connect();
  };
  const offline = () => onDrop(false);
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("online", wake);
  window.addEventListener("offline", offline);
  void connect();

  return () => {
    disposed = true;
    request?.abort();
    clearTimeout(timer);
    stop?.();
    window.removeEventListener("online", wake);
    window.removeEventListener("offline", offline);
    document.removeEventListener("visibilitychange", wake);
  };
}
