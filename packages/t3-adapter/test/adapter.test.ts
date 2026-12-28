import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { StudioEvent } from "@r2-t3/shared";
import { startAdapter } from "../src/adapter.ts";

const stock = [
  "thread.run_settled", "thread.needs_input", "thread.input_resolved",
  "thread.guest_request", "thread.guest_request_resolved", "pr.watch_wake",
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function fixture(names: string[]) {
  const threads: Record<string, unknown>[] = [];
  const polls: [string, string | null][] = [];
  const events: StudioEvent[] = [];
  const onStatus = vi.fn();
  vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
    const { id, method, params } = JSON.parse(String(init.body));
    const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id, result });
    if (method === "events/list") {
      return reply({ events: [
        ...names.map((name) => ({ name, delivery: ["poll", "stream", "webhook"] })),
        { name: "future.event", delivery: ["poll"] },
        { name: "workflow.run_ended", delivery: ["webhook"] },
      ] });
    }
    if (method === "tools/call" && params.name === "t3_thread_list") {
      threads.push(params.arguments);
      return reply({ structuredContent: {
        threads: [{ threadId: "thread:snap", title: "Boot thread", status: "running" }],
      } });
    }
    if (method !== "events/poll") throw new Error("Unexpected request");
    polls.push([params.name, params.cursor]);
    if (!names.includes(params.name)) {
      return Response.json({ jsonrpc: "2.0", id, error: { code: -32023, message: "Event not found" } });
    }
    return reply({ cursor: "c" + polls.length, events: [], truncated: false, hasMore: false, nextPollMs: 2500 });
  });
  const adapter = startAdapter({
    mcpUrl: "https://fixture.invalid/mcp",
    environmentId: "env-live",
    onEvents: (batch) => events.push(...batch),
    onStatus,
  });
  onTestFinished(adapter.stop);
  return { adapter, threads, polls, events, onStatus };
}

describe("T3 event discovery", () => {
  it("polls the stock catalog and uses the local environment ID only for mapped events", async () => {
    const { adapter, threads, polls, events, onStatus } = fixture(stock);
    expect(await adapter.probe()).toBe(true);
    expect(polls).toEqual(stock.map((name) => [name, null]));
    expect(threads).toMatchObject([{ allProjects: true }]);
    expect(threads[0]).not.toHaveProperty("environmentId");
    expect(events).toMatchObject([{ type: "agent.state", payload: { agentId: "env-live:t3:thread:snap" } }]);
    expect(onStatus.mock.calls.flat()).toEqual(["live"]);
  });

  it("does not claim a live connection without a supported pollable event", async () => {
    const { adapter, polls, onStatus } = fixture([]);
    expect(await adapter.probe()).toBe(false);
    expect(polls).toEqual([]);
    expect(onStatus).not.toHaveBeenCalledWith("live");
  });

  it("rediscovers disabled workflows and resumes each stream from its last accepted cursor", async () => {
    vi.useFakeTimers();
    const names = ["thread.needs_input", "workflow.run_started"];
    const { adapter, polls } = fixture(names);
    expect(await adapter.probe()).toBe(true);
    names.pop();
    expect(await adapter.probe()).toBe(false);
    expect(await adapter.probe()).toBe(true);
    expect(polls.at(-1)).toEqual(["thread.needs_input", "c3"]);
    names.push("workflow.run_started");
    vi.setSystemTime(Date.now() + 5 * 60_000);
    expect(await adapter.probe()).toBe(true);
    expect(polls.at(-1)).toEqual(["workflow.run_started", "c2"]);
  });
});
