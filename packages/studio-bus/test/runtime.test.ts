import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LabState } from "@r2-t3/shared";
import type { McpEventOccurrence } from "@r2-t3/t3-adapter";
import { describe, expect, it, onTestFinished } from "vitest";
import { journalPath, startStudio } from "../src/runtime.ts";

// The six names advertised by T3 Code 0.1.18 with Workflows disabled.
const defaults = [
  "thread.run_settled", "thread.needs_input", "thread.input_resolved",
  "thread.guest_request", "thread.guest_request_resolved", "pr.watch_wake",
];
const thread = {
  threadId: "private-thread", projectId: "private-project", title: "Release\u202Ereview",
  link: "https://private-link.example/", status: "running", updatedAt: "2026-12-28T10:00:00Z",
};

function origin(server: Server) {
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function publicState(server: Server, token: string): Promise<LabState> {
  const get = async (path: string) => {
    const response = await fetch(origin(server) + path, {
      headers: { authorization: "Bearer " + token },
      signal: AbortSignal.timeout(2_000),
    });
    expect(response.status).toBe(200);
    return response;
  };
  const response = await get("/api/state");
  const snapshot = await response.json();
  const stream = await get("/api/events?view=snapshot");
  const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
  let frame = "";
  try {
    while (!frame.includes("\n\n")) {
      const { value, done } = await reader.read();
      if (done) break;
      frame += value;
    }
  } finally {
    await reader.cancel();
  }
  expect(frame).toContain("event: snapshot\n");
  expect(JSON.parse(frame.match(/^data: (.+)$/m)![1]!)).toEqual(snapshot);
  expect(frame).not.toContain("private-");
  return snapshot;
}

async function fixture(names = defaults) {
  const dir = mkdtempSync(join(tmpdir(), "r2-t3-runtime-"));
  const history: McpEventOccurrence[] = [];
  const polled = new Map<string, string | null>();
  const source = { malformedList: false, thread: { ...thread } };
  const mcp = createServer(async (req, res) => {
    if (req.url !== "/mcp" || req.headers.authorization !== "Bearer private-mcp") {
      res.writeHead(401).end();
      return;
    }
    let body = "";
    for await (const chunk of req.setEncoding("utf8")) body += chunk;
    const { id, method, params: { name, cursor } } = JSON.parse(body);
    let result;
    if (method === "events/list") {
      result = { events: names.map((name) => ({ name, delivery: ["poll"] })) };
    } else if (method === "events/poll" && names.includes(name)) {
      polled.set(name, cursor);
      // A null cursor establishes a watermark, skipping prior occurrences.
      const start = cursor === null ? history.length : Number(cursor.split(".")[1]);
      result = {
        events: history.slice(start).filter((event) => event.name === name),
        cursor: `epoch.${history.length}`, truncated: false, hasMore: false, nextPollMs: 30_000,
      };
    } else if (method === "tools/call" && name === "t3_thread_list") {
      result = { structuredContent: source.malformedList ? {} : { threads: [source.thread], total: 1, nextCursor: null } };
    } else {
      res.writeHead(400).end();
      return;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
  });
  let studio: Awaited<ReturnType<typeof startStudio>> | undefined;
  async function stop() {
    if (!studio) return;
    const closed = once(studio.server, "close");
    studio.close();
    studio = undefined;
    await closed;
  }
  onTestFinished(async () => {
    await stop();
    const closed = once(mcp, "close");
    mcp.close();
    mcp.closeAllConnections();
    await closed;
    rmSync(dir, { recursive: true, force: true });
  });
  mcp.listen(0, "127.0.0.1");
  await once(mcp, "listening");
  const env = {
    STUDIO_BUS_PORT: "0", STUDIO_BUS_READ_TOKEN: "private-read", STUDIO_BUS_LOG: join(dir, "journal"),
    T3_MCP_URL: origin(mcp) + "/mcp", T3_MCP_TOKEN: "private-mcp", T3_ENVIRONMENT_ID: "test",
  };
  const journal = journalPath(env.STUDIO_BUS_LOG, env.T3_MCP_URL, env.T3_ENVIRONMENT_ID);
  async function refresh() {
    if (!studio?.adapter) throw new Error("T3 adapter is not running");
    await studio.adapter.probe();
    return publicState(studio.server, env.STUDIO_BUS_READ_TOKEN);
  }
  async function start(showTitles = false) {
    studio = await startStudio({ ...env, T3_SHOW_TITLES: showTitles ? "1" : "0" });
    return refresh();
  }
  function observe() {
    return fetch(origin(studio!.server) + "/api/events?view=snapshot", {
      headers: { authorization: "Bearer " + env.STUDIO_BUS_READ_TOKEN },
      signal: AbortSignal.timeout(3_000),
    });
  }
  return { start, stop, refresh, observe, history, polled, source, journal, checkpoint: journal + ".cursors" };
}

describe("live Studio Bus runtime", () => {
  it("updates and clears opt-in titles on the existing stream without recording them", async () => {
    const t3 = await fixture();
    await t3.start(true);
    const originalJournal = readFileSync(t3.journal, "utf8");
    const reader = (await t3.observe()).body!.pipeThrough(new TextDecoderStream()).getReader();
    try {
      expect((await reader.read()).value).toContain("Release review");
      t3.source.thread.title = "Revised title";
      await t3.refresh();
      expect((await reader.read()).value).toContain("Revised title");
      t3.source.thread.title = "";
      const reset = await t3.refresh();
      expect(reset.agents[0]?.name).toMatch(/^Thread [0-9A-F]{6}$/);
      expect((await reader.read()).value).toContain(reset.agents[0]!.name);
      expect(readFileSync(t3.journal, "utf8")).toBe(originalJournal);
    } finally {
      await reader.cancel();
    }
  });

  it("polls the stock event catalog and keeps the last good state on a malformed thread list", async () => {
    const t3 = await fixture();
    const before = await t3.start();
    expect(before.mode).toBe("t3-live");
    expect(new Set(t3.polled.keys())).toEqual(new Set(defaults));
    expect(before.agents).toMatchObject([{ status: "working" }]);
    expect(JSON.stringify(before)).not.toContain("Release");
    t3.source.malformedList = true;
    expect(await t3.refresh()).toMatchObject({ mode: "t3-degraded", agents: before.agents });
  });

  it("replays a workflow answer received offline and keeps display titles off disk", async () => {
    const t3 = await fixture([
      ...defaults, "workflow.run_started", "workflow.needs_input", "workflow.input_resolved",
      "workflow.run_paused", "workflow.run_resumed", "workflow.run_ended",
    ]);
    await t3.start(true);
    // Both T3 workflow milestones identify the same opening time.
    const question = `private-run:private-step:${thread.updatedAt}`;
    const request = {
      id: `workflow.needs_input:${question}`, type: "workflow.needs_input", occurredAt: thread.updatedAt,
      threadId: null, workflowRunId: "private-run", step: "private-step", question: "private-question",
    } as const;
    t3.history.push({ eventId: "private-open", name: request.type, timestamp: request.occurredAt, data: request });
    const pending = await t3.refresh();
    expect(pending.agents.map((agent) => agent.name)).toContain("Release review");
    expect(pending.approvals).toMatchObject([{ status: "pending" }]);
    await t3.stop();
    const timestamp = "2026-12-28T10:01:00Z";
    t3.history.push({
      eventId: "private-close", name: "workflow.input_resolved", timestamp,
      data: {
        id: `workflow.input_resolved:${question}`, type: "workflow.input_resolved", occurredAt: timestamp,
        threadId: null, workflowRunId: request.workflowRunId, step: request.step, resolution: "answered",
      },
    });
    const resumed = await t3.start();
    expect(t3.polled.get("workflow.input_resolved")).toBe("epoch.1");
    expect(resumed.approvals).toMatchObject([{ id: pending.approvals[0]!.id, status: "neutral" }]);
    expect(resumed.historyGapAt).toBeUndefined();
    expect(JSON.stringify(resumed)).not.toContain("Release");
    for (const file of [t3.journal, t3.checkpoint]) {
      expect(readFileSync(file, "utf8")).not.toMatch(/private-|Release/);
      if (process.platform !== "win32") expect(statSync(file).mode & 0o077).toBe(0);
    }
  });

  it("keeps a visible history gap across restarts after recovering a damaged checkpoint", async () => {
    const t3 = await fixture();
    await t3.start();
    await t3.stop();
    writeFileSync(t3.checkpoint, "{");
    const recovered = await t3.start();
    expect(recovered.mode).toBe("t3-live");
    expect(t3.polled.get("thread.needs_input")).toBeNull();
    expect(Date.parse(recovered.historyGapAt!)).toBeGreaterThan(0);
    await t3.stop();
    expect((await t3.start()).historyGapAt).toBe(recovered.historyGapAt);
  });
});
