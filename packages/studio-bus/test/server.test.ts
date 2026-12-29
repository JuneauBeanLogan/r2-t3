import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import type { LabState } from "@r2-t3/shared";
import { mapOccurrence, mapThreadSnapshot, signWebhook } from "@r2-t3/t3-adapter";
import { describe, expect, it, onTestFinished } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { startServer, type ServerOptions } from "../src/server.ts";

const read = { authorization: "Bearer read" };
const write = { authorization: "Bearer write", "content-type": "application/json" };
const message = { type: "agent.message", source: "dot", agentId: "dot", text: "Ready" };
const agent = { type: "agent.state", agentId: "dot", kind: "dot", stationId: "code-bench", status: "working" };
const at = "2026-05-01T12:00:00Z";

async function serve({ bus = new StudioBus(), ...options }: Partial<ServerOptions> = {}) {
  const server = startServer({
    bus, readToken: "read", writeToken: "write", webhook: {}, ...options, port: 0,
  });
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const request = (path: string, init?: RequestInit) => fetch(base + path, init);
  const post = (path: string, input: unknown, headers: Record<string, string> = {}) =>
    request(path, {
      method: "POST",
      headers: { ...write, ...headers },
      body: typeof input === "string" ? input : JSON.stringify(input),
    });

  async function stream(cursor?: string, view?: "snapshot") {
    const response = await request(view === "snapshot" ? "/events?view=snapshot" : "/events", {
      headers: { ...read, ...(cursor && { "last-event-id": cursor }) },
      signal: AbortSignal.timeout(3000),
    });
    expect(response.status).toBe(200);
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    return async function next() {
      while (!buffer.includes("\n\n")) {
        const { value, done } = await reader.read();
        if (done) throw new Error("SSE disconnected before the next frame");
        buffer += value;
      }
      const end = buffer.indexOf("\n\n");
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const [header, data] = frame.split("\ndata: ");
      return { header, data: JSON.parse(data!) };
    };
  }
  return { bus, request, post, stream };
}

describe("HTTP access", () => {
  it("exposes only journal counters on health and reports the same metrics on state", async () => {
    const dir = mkdtempSync(join(tmpdir(), "r2-journal-health-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const bus = new StudioBus({ logPath: join(dir, "events"), reportJournal: true });
    const { request } = await serve({ bus });
    bus.publish(message);
    bus.compact();
    const health = await (await request("/health")).json();
    const state = await (await request("/state", { headers: read })).json();
    expect(health.journal).toMatchObject({ events: 0, compactions: 1, recoveredTails: 0, overBudget: false });
    expect(health.journal).toEqual(state.journal);
    expect(JSON.stringify(health)).not.toContain(dir);
    expect(JSON.stringify(health)).not.toContain("Ready");
  });

  it("fails closed with no tokens configured", async () => {
    const { request } = await serve({ readToken: "", writeToken: "" });
    expect((await request("/state")).status).toBe(401);
  });

  it("allows an authenticated read from a configured origin with a shared token", async () => {
    const origin = "http://127.0.0.1:5173";
    const { request } = await serve({ token: "read", readToken: "", writeToken: "", origins: [origin] });
    const response = await request("/state", { headers: { ...read, origin } });
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(origin);
  });

  it("accepts a read token on state and requires write scope for ingest", async () => {
    const { request, post } = await serve();
    expect((await request("/state", { headers: read })).status).toBe(200);
    expect((await post("/ingest", message, read)).status).toBe(403);
  });

  it("blocks a foreign origin on both preflight and direct authenticated writes", async () => {
    const { bus, request, post } = await serve();
    const headers = { origin: "https://evil.example" };
    expect((await request("/ingest", { method: "OPTIONS", headers })).status).toBe(403);
    expect((await post("/ingest", message, headers)).status).toBe(403);
    expect(bus.snapshot().messages).toHaveLength(0);
  });

  it("rejects malformed, non-object and oversized bodies before publishing", async () => {
    const { bus, post } = await serve();
    for (const body of ["{", "null", "[]", "{}"]) {
      expect((await post("/ingest", body)).status, body).toBe(400);
    }
    const oversized = { ...message, text: "é".repeat(128 * 1024) };
    expect((await post("/ingest", oversized)).status).toBe(413);
    expect(bus.snapshot().messages).toHaveLength(0);
  });

  it("returns 413 on repeated oversized chunked uploads and still accepts the next event", async () => {
    const { bus, request, post } = await serve();
    const body = new Blob([JSON.stringify({ ...message, text: "x".repeat(1024 * 1024) })]);
    for (let attempt = 0; attempt < 2; attempt++) {
      const init = {
        method: "POST", headers: write, body: body.stream(), duplex: "half", signal: AbortSignal.timeout(2000),
      };
      const response = await request("/ingest", init);
      expect(response.status).toBe(413);
      expect(await response.json()).toHaveProperty("error");
    }
    expect((await post("/ingest", message)).status).toBe(202);
    expect(bus.snapshot().messages).toMatchObject([{ text: "Ready" }]);
  });
});

describe("operator actions", () => {
  it.each(["t3-live", "t3-degraded"] as const)("keeps %s read-only alongside independent bots", async (mode) => {
    const bus = new StudioBus({ mode });
    const { post } = await serve({ bus, demoBurst: () => ({ ok: true, durationMs: 0 }) });
    const before = bus.snapshot();
    const actions = {
      "/agents/dot/nudge": { text: "run" },
      "/approvals/gate": { decision: "approve" },
      "/computer/computer-rig/control": { action: "pause" },
      "/fleet/rebalance": { nodeId: "zamboni" },
      "/demo/burst": {},
      "/mission/chain": {},
    };
    for (const [path, body] of Object.entries(actions)) {
      expect((await post(path, body)).status, path).toBe(409);
    }
    for (const event of [
      { ...message, source: "t3-adapter" },
      { ...message, id: "t3-ms_reserved" },
      { ...message, nudge: { channel: "voice", text: "run" } },
    ]) {
      expect((await post("/ingest", event)).status, JSON.stringify(event)).toBe(403);
    }
    for (const event of [
      { ...message, agentId: "t3-thread_reserved" },
      { ...message, source: "t3-thread" },
      { ...message, source: "simulator" },
      { ...agent, kind: "t3-thread" },
      { ...agent, threadId: "upstream" },
      { type: "approval.resolved", approvalId: "gate", decision: "approve" },
    ]) {
      expect((await post("/ingest", event)).status, JSON.stringify(event)).toBe(409);
    }
    expect(bus.snapshot()).toEqual(before);
    expect((await post("/ingest", message)).status).toBe(202);
    expect(bus.snapshot().messages).toMatchObject([{ agentId: "dot", text: "Ready" }]);
  });

  it("distinguishes invalid and missing approvals and accepts only one concurrent decision", async () => {
    const { bus, post } = await serve();
    bus.publish({ type: "approval.requested", approvalId: "gate", agentId: "dot", title: "Gate", command: "ship" });
    expect((await post("/approvals/missing", { decision: "approve" })).status).toBe(404);
    expect((await post("/approvals/gate", { decision: "skip" })).status).toBe(400);
    const [approve, deny] = await Promise.all([
      post("/approvals/gate", { decision: "approve" }),
      post("/approvals/gate", { decision: "deny" }),
    ]);
    expect([approve.status, deny.status].sort()).toEqual([200, 409]);
    expect(bus.snapshot().approvals[0]?.status).toBe(approve.ok ? "approved" : "denied");
  });

  it("publishes a single consistent agent and message update for a voice nudge", async () => {
    const { bus, post } = await serve();
    bus.publish(agent);
    const observed: LabState[] = [];
    bus.subscribe((_, state) => observed.push(state));
    expect((await post("/agents/missing/nudge", { text: "run" })).status).toBe(404);
    expect((await post("/agents/dot/nudge", { text: "   " })).status).toBe(400);
    const response = await post("/agents/dot/nudge", { text: "  review  ", channel: "voice" });
    expect(response.status).toBe(200);
    expect(observed).toMatchObject([{
      agents: [{ id: "dot", task: "review", speech: "review" }],
      messages: [{ agentId: "dot", from: "operator", text: "Voice nudge: review" }],
    }]);
    expect(await response.json()).toMatchObject({ agent: observed[0]!.agents[0], state: observed[0] });
  });
});

describe("T3 delivery and SSE", () => {
  it("publishes a signed delivery, its retry and a matching poll once, with redacted public views", async () => {
    const bus = new StudioBus({ mode: "t3-live" });
    const secret = "whsec_" + Buffer.alloc(32, 7).toString("base64");
    const environmentId = "test";
    const { request, stream } = await serve({ bus, webhook: { secret, environmentId } });
    const next = await stream();
    expect((await next()).header).toBe("event: snapshot");
    const occurrence = {
      eventId: "private-hook", name: "thread.needs_input", timestamp: at,
      data: {
        id: "private-milestone", type: "thread.needs_input", occurredAt: at, kind: "approval",
        threadId: "private-thread", projectId: "private-project", requestId: "private-request", summary: "private-text",
      },
    } as const;
    const body = JSON.stringify(occurrence);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const headers = {
      "webhook-id": "delivery",
      "webhook-timestamp": timestamp,
      "webhook-signature": signWebhook(secret, "delivery", timestamp, body),
    };
    const deliver = (body: string) => request("/webhooks/t3", { method: "POST", body, headers });
    expect((await deliver(body + " ")).status).toBe(401);
    expect(bus.snapshot().milestones).toHaveLength(0);
    expect((await deliver(body)).status).toBe(200);
    expect(bus.snapshot().milestones).toHaveLength(1);
    expect((await deliver(body)).status).toBe(200);
    bus.publishBatch(mapOccurrence({ ...occurrence, eventId: "private-poll" }, { environmentId }));

    const frames = [await next(), await next(), await next()];
    expect(frames.map(({ data }) => data.event.type)).toEqual(["thread.milestone", "agent.state", "approval.requested"]);
    expect(frames[2]!.data.event.payload.command).toBe("redacted");
    const state = await (await request("/state", { headers: read })).json();
    const threadId = state.agents[0].id;
    expect(threadId).toMatch(/^t3-thread_/);
    expect(state).toMatchObject({
      agents: [{ threadId }],
      milestones: [{ threadId, projectId: "redacted" }],
      approvals: [{ agentId: threadId, status: "pending", command: "redacted" }],
    });
    expect(JSON.stringify([frames, state])).not.toContain("private-");
    bus.setMode("t3-degraded");
    expect((await next()).header).toBe("event: snapshot");
  });

  it("sends a fresh snapshot then only events after Last-Event-ID", async () => {
    const { bus, stream } = await serve();
    bus.publish({ ...message, id: "evt_one" });
    bus.publish({ ...message, id: "evt_two" });
    const next = await stream("evt_one");
    expect((await next()).header).toBe("event: snapshot");
    expect((await next()).header).toBe("id: evt_two\nevent: studio");
    bus.publish({ ...message, id: "evt_three" });
    expect((await next()).header).toBe("id: evt_three\nevent: studio");
  });

  it("resumes a large replay at the newest cursor with one snapshot and continues streaming", async () => {
    const { bus, stream } = await serve();
    for (let i = 0; i < 90; i++) bus.publish({ ...message, id: `e${i}`, text: "x".repeat(180) });
    const next = await stream("e1");
    const snapshot = await next();
    expect(snapshot.header).toBe("id: e89\nevent: snapshot");
    expect(snapshot.data.messages.at(-1).id).toBe("e89");
    bus.publish({ ...message, id: "e90" });
    expect((await next()).header).toBe("id: e90\nevent: studio");
  });

  it("skips replay and coalesces new messages for a snapshot-only observer", async () => {
    const { bus, stream } = await serve({ bus: new StudioBus({ mode: "t3-live" }) });
    bus.publish({ ...message, id: "seen" });
    bus.publish({ ...message, id: "missed" });
    const next = await stream("seen", "snapshot");
    expect((await next()).data.messages).toHaveLength(2);
    bus.publish({ ...message, id: "first" });
    bus.publish({ ...message, id: "second" });
    const update = await next();
    expect(update.header).toBe("event: snapshot");
    expect(update.data.messages.at(-1).id).toBe("second");
    bus.setMode("t3-degraded");
    expect((await next()).data.mode).toBe("t3-degraded");
  });

  it("coalesces a thread list into one snapshot at its last cursor", async () => {
    const bus = new StudioBus({ mode: "t3-live" });
    const { stream } = await serve({ bus });
    const next = await stream();
    expect((await next()).data.agents).toEqual([]);
    const rows = Array.from({ length: 300 }, (_, i) =>
      mapThreadSnapshot({ threadId: `private-${i}`, updatedAt: at, status: "running" }, "test")[0]!,
    );
    bus.reconcileThreads(rows);
    const snapshot = await next();
    expect(snapshot.header).toBe(`id: ${rows.at(-1)!.id}\nevent: snapshot`);
    expect(snapshot.data.agents).toHaveLength(rows.length);
    expect(JSON.stringify(snapshot)).not.toContain("private-");
    bus.setMode("t3-degraded");
    expect(await next()).toMatchObject({ header: "event: snapshot", data: { mode: "t3-degraded" } });
  });
});
