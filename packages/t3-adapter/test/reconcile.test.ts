import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { startAdapter, type AdapterOptions } from "../src/adapter.ts";
import { T3McpClient, type EventPage } from "../src/mcp.ts";
import { request, thread } from "./fixtures.ts";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function page(cursor: string, overrides: Partial<EventPage> = {}): EventPage {
  return { cursor, events: [], hasMore: false, truncated: false, nextPollMs: 30_000, ...overrides };
}

function setup() {
  const list = vi.spyOn(T3McpClient.prototype, "listEvents").mockResolvedValue([request.name]);
  const poll = vi.spyOn(T3McpClient.prototype, "poll").mockResolvedValue(page("epoch.0"));
  const threads = vi.spyOn(T3McpClient.prototype, "threadSnapshot")
    .mockResolvedValue({ threads: [], complete: true });
  const onEvents = vi.fn<AdapterOptions["onEvents"]>();
  const onSnapshot = vi.fn<NonNullable<AdapterOptions["onSnapshot"]>>();
  const onCursors = vi.fn<NonNullable<AdapterOptions["onCursors"]>>();
  const onStatus = vi.fn<AdapterOptions["onStatus"]>();
  const onGap = vi.fn<NonNullable<AdapterOptions["onGap"]>>();
  const start = (options: Partial<AdapterOptions> = {}) => {
    const adapter = startAdapter({
      mcpUrl: "https://fixture.invalid/mcp", onEvents, onSnapshot, onCursors, onStatus, onGap, ...options,
    });
    onTestFinished(adapter.stop);
    return adapter;
  };
  return { start, list, poll, threads, onEvents, onSnapshot, onCursors, onStatus, onGap };
}

describe("read-only reconciliation", () => {
  it("resumes both cursors when T3 Workflows is turned off and back on", async () => {
    vi.useFakeTimers();
    const { start, list, poll, onStatus } = setup();
    const enabled = [request.name, "workflow.run_started"] as const;
    list.mockResolvedValueOnce([...enabled])
      .mockResolvedValueOnce([request.name])
      .mockResolvedValueOnce([...enabled]);
    let count = 0;
    poll.mockImplementation(async (name) => {
      count++;
      if (name === "workflow.run_started" && count === 4) throw new Error("T3 MCP error -32023");
      return page("cursor-" + count);
    });
    const adapter = start();
    await adapter.probe();
    await adapter.probe();
    await adapter.probe();
    vi.setSystemTime(Date.now() + 5 * 60_000);
    await adapter.probe();
    expect(onStatus.mock.calls.flat()).toEqual(["live", "stale", "live", "live"]);
    expect(poll.mock.calls).toEqual([
      [request.name, null], ["workflow.run_started", null],
      [request.name, "cursor-1"], ["workflow.run_started", "cursor-2"],
      [request.name, "cursor-3"],
      [request.name, "cursor-5"], ["workflow.run_started", "cursor-2"],
    ]);
  });

  it("resumes after a transport error, drains retained pages on a gap, then reconciles once", async () => {
    const { start, poll, onStatus, onEvents, onCursors, onSnapshot, onGap } = setup();
    poll.mockResolvedValueOnce(page("epoch.1"))
      .mockRejectedValueOnce(new Error("private"))
      .mockResolvedValueOnce(page("new.1", { events: [request], hasMore: true, truncated: true }))
      .mockResolvedValueOnce(page("new.2"));
    const adapter = start();
    expect(await adapter.probe()).toBe(true);
    expect(await adapter.probe()).toBe(false);
    expect(await adapter.probe()).toBe(true);
    expect(poll.mock.calls.map(([, cursor]) => cursor)).toEqual([null, "epoch.1", "epoch.1", "new.1"]);
    expect(onStatus.mock.calls.flat()).toEqual(["live", "stale", "live"]);
    expect(onGap).toHaveBeenCalledWith([request.name]);
    expect(onGap).toHaveBeenCalledBefore(onEvents);
    expect(onEvents.mock.calls[0]?.[0].map((e) => e.type)).toEqual([
      "thread.milestone", "agent.state", "approval.requested",
    ]);
    expect(onCursors.mock.calls.flat()).toEqual([{ [request.name]: "epoch.1" }, { [request.name]: "new.2" }]);
    expect(onSnapshot.mock.calls).toEqual([[[]], [[]]]);
  });

  it("does not checkpoint before publication, and restores saved positions after restart", async () => {
    const { start, poll, onEvents, onCursors } = setup();
    poll.mockResolvedValue(page("epoch.2", { events: [request] }));
    onEvents.mockImplementationOnce(() => { throw new Error("journal unavailable"); });
    const old = { [request.name]: "epoch.1", "workflow.run_ended": "epoch.0" };
    const first = start({ initialCursors: old });
    expect(await first.probe()).toBe(false);
    expect(onCursors).not.toHaveBeenCalled();
    expect(await first.probe()).toBe(true);
    first.stop();
    const saved = onCursors.mock.calls[0]![0];
    expect(saved).toEqual({ [request.name]: "epoch.2", "workflow.run_ended": "epoch.0" });
    poll.mockResolvedValue(page("epoch.2"));
    expect(await start({ initialCursors: saved }).probe()).toBe(true);
    expect(poll.mock.calls.map(([, cursor]) => cursor)).toEqual(["epoch.1", "epoch.1", "epoch.2"]);
    expect(onCursors).toHaveBeenCalledTimes(1);
  });

  it("orders requests before simultaneous resolutions across separately polled streams", async () => {
    const { start, list, poll, onEvents } = setup();
    list.mockResolvedValue(["thread.input_resolved", request.name]);
    poll.mockImplementation(async (name) => page("epoch.1", {
      events: [name === request.name ? request : {
        ...request, name, data: { ...request.data, type: name, id: "resolved", resolution: "resolved" },
      }],
    }));
    expect(await start().probe()).toBe(true);
    const related = onEvents.mock.calls[0]![0].filter((e) => e.type.startsWith("approval."));
    expect(related.map((event) => event.type)).toEqual(["approval.requested", "approval.resolved"]);
  });

  it("keeps the initial watermark when the first thread listing fails", async () => {
    const { start, threads, onSnapshot, onStatus, poll } = setup();
    threads.mockRejectedValueOnce(new Error("snapshot failed"));
    const adapter = start();
    expect(await adapter.probe()).toBe(false);
    expect(onStatus).toHaveBeenCalledWith("degraded");
    expect(onSnapshot).not.toHaveBeenCalled();
    expect(await adapter.probe()).toBe(true);
    expect(poll).toHaveBeenLastCalledWith(request.name, "epoch.0");
    expect(threads).toHaveBeenLastCalledWith({ liveOnly: false, includeTitles: false });
  });

  it("honors nextPollMs and uses lightweight live-only listings between full scans", async () => {
    vi.useFakeTimers();
    const { start, poll, threads, onSnapshot, onEvents } = setup();
    const adapter = start();
    await adapter.probe();
    threads.mockResolvedValue({ complete: false, threads: [thread] });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(poll).toHaveBeenCalledTimes(2);
    expect(threads).toHaveBeenLastCalledWith({ liveOnly: true, includeTitles: false });
    expect(onSnapshot).toHaveBeenCalledTimes(1);
    expect(onEvents.mock.calls[0]?.[0][0]?.payload).toMatchObject({ snapshot: true, status: "working" });
    await vi.advanceTimersByTimeAsync(270_000);
    expect(threads).toHaveBeenLastCalledWith({ liveOnly: false, includeTitles: false });
    adapter.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["queued", "preparing", "starting", "waiting"])(
    "checks the unfiltered list when a %s thread disappears with no milestone", async (status) => {
      const { start, threads, onSnapshot } = setup();
      threads.mockResolvedValueOnce({ threads: [{ ...thread, status }], complete: true })
        .mockResolvedValueOnce({ threads: [], complete: false })
        .mockResolvedValueOnce({ threads: [{ ...thread, status: "cancelled" }], complete: true });
      const adapter = start();
      await adapter.probe();
      await adapter.probe();
      expect(threads.mock.calls.map(([options]) => options?.liveOnly)).toEqual([false, true, false]);
      expect(onSnapshot.mock.calls.at(-1)?.[0][0]?.payload.status).toBe("idle");
    },
  );

  it("stays live and preserves unlisted work when an indexed thread has no shell", async () => {
    const { start, threads, onSnapshot, onEvents, onStatus } = setup();
    threads.mockResolvedValueOnce({ threads: [thread], complete: true, sparse: true });
    expect(await start().probe()).toBe(true);
    expect(onEvents).toHaveBeenCalledOnce();
    expect(onSnapshot).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenCalledWith("live");
  });

  it("keeps useful rows but retries a shifting full scan before reporting live", async () => {
    const { start, threads, onSnapshot, onEvents, onStatus } = setup();
    threads.mockResolvedValueOnce({ threads: [thread], complete: false });
    const adapter = start();
    expect(await adapter.probe()).toBe(false);
    expect(onEvents).toHaveBeenCalledOnce();
    expect(onSnapshot).not.toHaveBeenCalled();
    expect(await adapter.probe()).toBe(true);
    expect(onStatus.mock.calls.flat()).toEqual(["degraded", "live"]);
    expect(threads.mock.calls.map(([options]) => options?.liveOnly)).toEqual([false, false]);
  });

  it("coalesces concurrent probes and cancels in-flight HTTP without late callbacks", async () => {
    const onStatus = vi.fn();
    const onEvents = vi.fn();
    const fetch = vi.fn((_url: URL, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);
    const adapter = startAdapter({ mcpUrl: "https://fixture.invalid/mcp", onStatus, onEvents });
    const first = adapter.probe();
    expect(adapter.probe()).toBe(first);
    adapter.stop();
    expect(await first).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onStatus).not.toHaveBeenCalled();
    expect(onEvents).not.toHaveBeenCalled();
  });
});
