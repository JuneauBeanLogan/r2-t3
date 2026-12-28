import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LabState } from "@r2-t3/shared";
import { postNudge } from "./api.ts";
import { connectBus } from "./connection.ts";

const live: LabState = {
  mode: "t3-live", updatedAt: "2026-12-28T10:00:00Z",
  agents: [], approvals: [], computers: [], fleet: [], messages: [], milestones: [], stations: [],
};
const simulator: LabState = {
  ...live, mode: "simulator",
  agents: [{
    id: "dot", name: "Dot", kind: "dot", role: "Planner", stationId: "review-desk", modelFamily: "studio",
    status: "working", task: "Review", speech: null, updatedAt: live.updatedAt, threadId: null, computerStationId: null,
  }],
};
const message = { type: "agent.message", payload: { text: "Hello", agentId: "dot", from: "Dot" } };

class Stream extends EventTarget {
  static CLOSED = 2;
  readyState = 1;
  constructor(readonly url: string) {
    super();
    streams.push(this);
  }
  close() {
    this.readyState = Stream.CLOSED;
  }
  emit(type: string, value?: unknown) {
    this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(value) }));
  }
}

const streams: Stream[] = [];
const fetchMock = vi.fn<typeof fetch>();
const update = vi.fn();
const unavailable = vi.fn();
let stop: (() => void) | undefined;

const stalledRequest: typeof fetch = (_, init) => new Promise((_, reject) => {
  init!.signal!.addEventListener("abort", () => reject(new Error("aborted")));
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("EventSource", Stream);
  // Exercise the same APIs available on iPhones without AbortSignal.any/timeout.
  vi.stubGlobal("AbortSignal", {});
  vi.stubGlobal("fetch", fetchMock.mockImplementation(async () => Response.json(live)));
});

afterEach(() => {
  stop?.();
  stop = undefined;
  streams.length = 0;
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function start(snapshot = live) {
  fetchMock.mockResolvedValueOnce(Response.json(snapshot));
  stop = connectBus({ update, unavailable });
  await vi.advanceTimersByTimeAsync(0);
  return streams[0]!;
}

describe("Studio Bus browser connection", () => {
  it("retains a degraded snapshot across failed native retries, then recovers", async () => {
    const stream = await start();
    expect(stream.url).toBe("/api/events?view=snapshot");
    const degraded = { ...live, mode: "t3-degraded" };
    stream.emit("snapshot", degraded);
    expect(update.mock.calls.at(-1)?.[0]).toEqual({ link: "live", state: degraded });
    stream.emit("error");
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(3_000);
      stream.emit("error");
      stream.emit("heartbeat");
    }
    fetchMock.mockResolvedValueOnce(new Response("", { status: 503 }));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(stream.readyState).toBe(Stream.CLOSED);
    expect(update).toHaveBeenLastCalledWith({ link: "reconnecting", state: degraded });
    await vi.advanceTimersByTimeAsync(2_000);
    streams[1]!.emit("snapshot", live);
    expect(update.mock.calls.at(-1)?.[0]).toEqual({ link: "live", state: live });
    expect(unavailable).not.toHaveBeenCalled();
  });

  it("accepts native recovery before the grace period elapses", async () => {
    const stream = await start();
    stream.emit("snapshot", live);
    window.dispatchEvent(new Event("offline"));
    expect(update).toHaveBeenLastCalledWith({ state: live, link: "reconnecting" });
    await vi.advanceTimersByTimeAsync(3_000);
    stream.emit("snapshot", live);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(update.mock.calls.at(-1)?.[0]).toEqual({ state: live, link: "live" });
  });

  it.each([
    { first: live, other: simulator },
    { first: simulator, other: live },
  ])("rejects a switch from $first.mode to $other.mode via SSE and REST", async ({ first, other }) => {
    const stream = await start(first);
    stream.emit("snapshot", first);
    stream.emit("snapshot", other);
    fetchMock.mockResolvedValueOnce(Response.json(other));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(streams).toHaveLength(1);
    expect(update.mock.calls.every(([feed]) => feed.state.mode === first.mode)).toBe(true);
    expect(update.mock.calls.at(-1)?.[0].link).toBe("reconnecting");
  });

  it("does not let heartbeat-only or half-open streams appear live", async () => {
    const stream = await start();
    await vi.advanceTimersByTimeAsync(9_000);
    stream.emit("heartbeat");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(stream.readyState).toBe(Stream.CLOSED);
    const next = streams[1]!;
    next.emit("snapshot", live);
    await vi.advanceTimersByTimeAsync(40_000);
    next.emit("heartbeat");
    await vi.advanceTimersByTimeAsync(40_000);
    expect(next.readyState).not.toBe(Stream.CLOSED);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(next.readyState).toBe(Stream.CLOSED);
    expect(update.mock.calls.at(-1)?.[0].link).toBe("reconnecting");
  });

  it.each([
    ["null agent", { event: message, state: { ...simulator, agents: [null] } }],
    ["unknown status", { event: message, state: { ...simulator, agents: [{ ...simulator.agents[0], status: "constructor" }] } }],
    ["missing sender", { event: { ...message, payload: { text: "Hello", agentId: "dot" } }, state: simulator }],
  ])("keeps the last snapshot after a %s and ignores late callbacks", async (_, packet) => {
    const stream = await start(simulator);
    expect(stream.url).toBe("/api/events");
    stream.emit("snapshot", simulator);
    stream.emit("studio", { event: message, state: simulator });
    expect(update).toHaveBeenLastCalledWith({ state: simulator, link: "live" }, message);
    stream.emit("studio", packet);
    stream.emit("snapshot", simulator);
    expect(stream.readyState).toBe(Stream.CLOSED);
    expect(update).toHaveBeenLastCalledWith({ state: simulator, link: "reconnecting" });
  });

  it("backs off after HTTP and JSON failures without ever entering a simulator", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(new Response("<html>"))
      .mockResolvedValueOnce(Response.json({ ...live, milestones: [{ title: {} }] }));
    stop = connectBus({ update, unavailable });
    await vi.advanceTimersByTimeAsync(6_999);
    expect(unavailable).toHaveBeenCalledTimes(3);
    expect(update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(streams[0]?.url).toBe("/api/events?view=snapshot");
  });

  it("times out a stalled initial fetch and retries", async () => {
    fetchMock.mockImplementationOnce(stalledRequest);
    stop = connectBus({ update, unavailable });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(unavailable).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(streams).toHaveLength(1);
  });

  it("marks a waking connection stale immediately and aborts a pending refresh on disposal", async () => {
    const stream = await start();
    stream.emit("snapshot", live);
    fetchMock.mockImplementationOnce(stalledRequest);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("online"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith({ state: live, link: "reconnecting" });
    const signal = fetchMock.mock.calls.at(-1)?.[1]?.signal;
    stop!();
    await vi.advanceTimersByTimeAsync(0);
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts a stuck write and never retries it automatically", async () => {
    fetchMock.mockImplementationOnce(stalledRequest);
    const result = expect(postNudge("dot", "Review", "text")).rejects.toThrow("aborted");
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
