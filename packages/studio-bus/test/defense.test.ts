import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { startServer } from "../src/server.ts";
import { redactState } from "../src/server.ts";

describe("durable bus", () => {
  it("deduplicates a replayed event id across restart", () => {
    const dir = mkdtempSync(join(tmpdir(), "r2t3-"));
    const logPath = join(dir, "events.jsonl");
    const first = new StudioBus({ logPath });
    const event = {
      id: "evt_same",
      type: "agent.message",
      source: "dot",
      payload: { agentId: "dot", from: "Dot", text: "once" },
    };
    first.publish(event);
    first.publish(event);
    expect(first.snapshot().messages.filter((message) => message.text === "once")).toHaveLength(1);

    const second = new StudioBus({ logPath });
    second.publish(event);
    expect(second.snapshot().messages.filter((message) => message.text === "once")).toHaveLength(1);
  });

  it("ignores a late resolution for an already closed approval", () => {
    const bus = new StudioBus();
    bus.publish({
      type: "approval.requested",
      payload: {
        approvalId: "ap1",
        agentId: "grok-bot",
        stationId: "computer-rig",
        title: "Gate",
        detail: "d",
        command: "ship",
      },
    });
    bus.publish({
      type: "approval.resolved",
      payload: { approvalId: "ap1", decision: "deny", resolution: "expired", actor: "t3" },
    });
    bus.publish({
      type: "approval.resolved",
      payload: { approvalId: "ap1", decision: "approve", resolution: "approved", actor: "t3" },
    });
    expect(bus.store.approvals.get("ap1")?.status).toBe("expired");
  });
});

describe("auth and cors", () => {
  it("fails closed without a token and rejects a foreign origin", async () => {
    const bus = new StudioBus();
    const server = startServer({
      port: 18787,
      host: "127.0.0.1",
      bus,
      token: "",
      origins: ["http://127.0.0.1:5173"],
      webhook: {},
    });
    await new Promise((resolve) => server.once("listening", resolve));
    const denied = await fetch("http://127.0.0.1:18787/api/state");
    expect(denied.status).toBe(401);
    const preflight = await fetch("http://127.0.0.1:18787/api/state", {
      method: "OPTIONS",
      headers: { origin: "https://evil.example" },
    });
    expect(preflight.status).toBe(403);
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  it("rejects a read token on a write route", async () => {
    const bus = new StudioBus();
    const server = startServer({
      port: 18789,
      host: "127.0.0.1",
      bus,
      readToken: "read-token",
      writeToken: "write-token",
      origins: ["http://127.0.0.1:5173"],
      webhook: {},
    });
    await new Promise((resolve) => server.once("listening", resolve));
    const read = await fetch("http://127.0.0.1:18789/api/state", {
      headers: { authorization: "Bearer read-token" },
    });
    expect(read.status).toBe(200);
    const write = await fetch("http://127.0.0.1:18789/api/ingest", {
      method: "POST",
      headers: { authorization: "Bearer read-token", "content-type": "application/json" },
      body: JSON.stringify({ type: "agent.message", payload: { agentId: "dot", from: "Dot", text: "nope" } }),
    });
    expect(write.status).toBe(403);
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  it("allows an authenticated read from an allowlisted origin", async () => {
    const bus = new StudioBus();
    const server = startServer({
      port: 18788,
      host: "127.0.0.1",
      bus,
      token: "test-token",
      origins: ["http://127.0.0.1:5173"],
      webhook: {},
    });
    await new Promise((resolve) => server.once("listening", resolve));
    const ok = await fetch("http://127.0.0.1:18788/api/state", {
      headers: { authorization: "Bearer test-token", origin: "http://127.0.0.1:5173" },
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173");
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });
});

describe("simulator isolation", () => {
  it("tags mission chain and fleet events as simulator, not t3-adapter", async () => {
    const bus = new StudioBus();
    const sources: string[] = [];
    bus.subscribe((event) => sources.push(event.source));
    const { runMissionChain } = await import("../src/missionChain.ts");
    const { rebalanceFleet } = await import("../src/fleet.ts");
    await runMissionChain(bus, { delayMs: 0 });
    rebalanceFleet(bus, "zamboni");
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((source) => source === "simulator")).toBe(true);
  });
});

describe("public redaction", () => {
  it("strips thread ids from public state", () => {
    const bus = new StudioBus();
    bus.publish({
      type: "agent.state",
      payload: {
        agentId: "t3-forge",
        kind: "t3-thread",
        stationId: "code-bench",
        status: "working",
        threadId: "thread:secret",
      },
    });
    const redacted = redactState(bus.snapshot());
    expect(redacted.agents.find((agent) => agent.id === "t3-forge")?.threadId).toBe("redacted");
  });
});
