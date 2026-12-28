import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { expect, it, vi } from "vitest";
import { startAdapter, type AdapterOptions } from "../src/adapter.ts";
import { thread } from "./fixtures.ts";

interface Call {
  id: number;
  method: string;
  params: { name?: string; arguments?: Record<string, unknown>; cursor?: string | null };
  headers: IncomingHttpHeaders;
}

it("uses the stateless MCP wire format and only the advertised read-only surface", async () => {
  const calls: Call[] = [];
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString()) as Call;
    calls.push({ ...body, headers: req.headers });
    const { method, id, params } = body;
    const reply = (result: object) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ jsonrpc: "2.0", id, result: { resultType: "complete", ...result } }));
    };
    if (method === "events/list") {
      return reply({ events: [
        { name: "thread.run_settled", delivery: ["poll", "push", "webhook"] },
        { name: "thread.guest_request", delivery: ["webhook"] },
        { name: "future.extension", delivery: ["poll"] },
      ] });
    }
    if (method === "events/poll") {
      return reply({ events: [], cursor: "boot.0", hasMore: false, truncated: false, nextPollMs: 30_000 });
    }
    if (params.arguments?.statuses) {
      return reply({ structuredContent: { total: 0, threads: [], nextCursor: null } });
    }
    if (params.arguments?.cursor === undefined) {
      return reply({ structuredContent: { total: 2, threads: [thread], nextCursor: 1 } });
    }
    const second = { total: 2, nextCursor: null, threads: [{ ...thread, threadId: "two", title: "" }] };
    reply({ content: [{ type: "text", text: JSON.stringify(second) }] });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("missing server port");
  const onEvents = vi.fn();
  const onSnapshot = vi.fn<NonNullable<AdapterOptions["onSnapshot"]>>();
  const onThreadTitles = vi.fn();
  const onStatus = vi.fn();
  const adapter = startAdapter({
    mcpUrl: `http://127.0.0.1:${address.port}/mcp`,
    environmentId: "local-label",
    token: "read-only",
    onEvents, onSnapshot, onThreadTitles, onStatus,
  });
  try {
    expect(await adapter.probe()).toBe(true);
    expect(await adapter.probe()).toBe(true);
    expect(calls.map(({ method, params }) => [method, params.name])).toEqual([
      ["events/list", undefined],
      ["events/poll", "thread.run_settled"],
      ["tools/call", "t3_thread_list"],
      ["tools/call", "t3_thread_list"],
      ["events/poll", "thread.run_settled"],
      ["tools/call", "t3_thread_list"],
    ]);
    for (const { method, params, headers } of calls) {
      expect(headers.authorization).toBe("Bearer read-only");
      expect(headers["mcp-method"]).toBe(method);
      expect(headers["mcp-name"]).toBe(params.name);
      expect(headers["mcp-protocol-version"]).toBe("2026-07-28");
      expect(params).toMatchObject({ _meta: {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": { extensions: { "io.modelcontextprotocol/events": {} } },
      } });
    }
    expect(calls[1]?.params).toMatchObject({ cursor: null, arguments: { includeSubagentChildren: true } });
    expect(calls[2]?.params.arguments).toEqual({ allProjects: true, limit: 100 });
    expect(calls[3]?.params.arguments).toEqual({ allProjects: true, limit: 100, cursor: 1 });
    expect(calls[4]?.params.cursor).toBe("boot.0");
    expect(calls[5]?.params.arguments).toEqual({
      allProjects: true, limit: 100, statuses: ["queued", "preparing", "starting", "running", "waiting"],
    });
    expect(onSnapshot).toHaveBeenCalledTimes(1);
    const rows = onSnapshot.mock.calls[0]![0];
    expect(rows).toHaveLength(2);
    const row = rows[0]!.payload;
    expect(row).toMatchObject({ snapshot: true, modelFamily: "anthropic", modelLine: "claude" });
    expect(onThreadTitles).toHaveBeenNthCalledWith(1, new Map([[row.agentId, thread.title]]), true);
    expect(onThreadTitles).toHaveBeenNthCalledWith(2, new Map(), false);
    expect(JSON.stringify(rows)).not.toMatch(/private|local-label/i);
    expect(onEvents).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenCalledWith("live");
  } finally {
    adapter.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
