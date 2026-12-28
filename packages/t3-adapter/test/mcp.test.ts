import { afterEach, describe, expect, it, vi } from "vitest";
import { T3McpClient, validateMcpUrl } from "../src/mcp.ts";
import { request, thread } from "./fixtures.ts";

const mcpUrl = "https://fixture.invalid/mcp";
const list = { events: [{ name: request.name, delivery: ["poll"] }] };
const rpc = (result: unknown, id = 1) => Response.json({ jsonrpc: "2.0", id, result });
const client = () => new T3McpClient({ mcpUrl });

afterEach(() => vi.unstubAllGlobals());

describe("stateless T3 MCP transport", () => {
  it("ignores SSE notifications and cancels an open stream once the matching result arrives", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream({
      start(controller) {
        for (const chunk of [
          ': ping\r\n\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\n',
          'dat', 'a:{"jsonrpc":"2.0","id":1,\r\n', 'data: "result":', JSON.stringify(list), '}\r\n\r\n',
        ]) controller.enqueue(new TextEncoder().encode(chunk));
      },
      cancel,
    });
    vi.stubGlobal("fetch", async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }));
    expect(await client().listEvents()).toEqual([request.name]);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it.each([
    "http://example.invalid/mcp",
    "http://127.evil.invalid/mcp",
    "https://user:private@example.invalid/mcp",
    "ftp://example.invalid/mcp",
    "https://example.invalid/mcp?token=private",
    "https://example.invalid/mcp#private",
    "https://example.invalid/other",
  ])("rejects unsafe bearer target %s before fetch", async (url) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const mcp = new T3McpClient({ mcpUrl: url, token: "private" });
    await expect(mcp.listEvents()).rejects.toThrow(/Invalid T3 MCP URL|requires HTTPS/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("normalizes the loopback MCP endpoint before OAuth or polling", () => {
    expect(validateMcpUrl("http://[::1]:3773/mcp/").href).toBe("http://[::1]:3773/mcp");
    expect(() => validateMcpUrl("http://example.invalid/mcp")).toThrow(/requires HTTPS/);
  });

  it("fails closed for HTTP, JSON-RPC, protocol and decoding errors without echoing remote data", async () => {
    for (const response of [
      new Response("private", { status: 401 }),
      new Response("private"),
      Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32023, message: "private" } }),
      rpc(list, 2),
      rpc({ events: [] }),
      rpc({ events: [{ name: request.name, delivery: ["webhook"] }] }),
      new Response("private" + " ".repeat(2 * 1024 * 1024)),
    ]) {
      vi.stubGlobal("fetch", async () => response);
      await expect(client().listEvents()).rejects.toThrow(/^(?!.*private).*T3/);
    }
  });

  it("rejects malformed poll pages instead of silently advancing a cursor", async () => {
    const valid = { events: [request], cursor: "c2", hasMore: false, truncated: false, nextPollMs: 30_000 };
    for (const bad of [
      { cursor: null }, { hasMore: true, cursor: "c1" }, { truncated: 1 }, { nextPollMs: -1 },
      { events: [null] }, { events: [{ ...request, name: "thread.input_resolved" }] },
      { events: [{ ...request, data: { ...request.data, requestId: null } }] },
    ]) {
      vi.stubGlobal("fetch", async () => rpc({ ...valid, ...bad }));
      await expect(client().poll(request.name, "c1")).rejects.toThrow(/T3 poll/);
    }
  });

  it("rejects tool-level errors and nonadvancing thread cursors", async () => {
    for (const result of [
      { isError: true, content: [{ type: "text", text: "private" }] },
      { structuredContent: { total: 2, nextCursor: 0, threads: [] } },
      { structuredContent: { total: 1, nextCursor: null, threads: [null] } },
    ]) {
      vi.stubGlobal("fetch", async () => rpc(result));
      await expect(client().listThreads()).rejects.toThrow(/T3 thread/);
    }
  });

  it("uses reported totals rather than rejecting large lists cut short by T3's byte budget", async () => {
    let index = 0;
    vi.stubGlobal("fetch", async () => {
      const row = { ...thread, threadId: String(++index) };
      const page = { total: 101, nextCursor: index === 101 ? null : index, threads: [row] };
      return rpc({ structuredContent: page }, index);
    });
    const snapshot = await client().threadSnapshot();
    expect(snapshot.complete).toBe(true);
    expect(snapshot.threads).toHaveLength(101);
    expect(snapshot.threads[0]).not.toHaveProperty("title");
  });

  it("follows index cursors through an empty page and accepts a missing thread shell", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(rpc({ structuredContent: { total: 2, nextCursor: 1, threads: [] } }))
      .mockResolvedValueOnce(rpc({ structuredContent: { total: 2, nextCursor: null, threads: [thread] } }, 2));
    vi.stubGlobal("fetch", fetch);
    const snapshot = await client().threadSnapshot();
    expect(snapshot).toMatchObject({ complete: true, sparse: true, threads: [{ threadId: thread.threadId }] });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not retire missing threads when a changing offset list repeats a row", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(rpc({ structuredContent: { total: 2, nextCursor: 1, threads: [thread] } }))
      .mockResolvedValueOnce(rpc({ structuredContent: { total: 3, nextCursor: 2, threads: [thread] } }, 2));
    vi.stubGlobal("fetch", fetch);
    const snapshot = await client().threadSnapshot();
    expect(snapshot.complete).toBe(false);
    expect(snapshot.threads).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
