import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { startAdapter } from "../src/adapter.ts";
import type { StudioEvent } from "@r2-t3/shared";

describe("adapter snapshot reconciliation", () => {
  it("lists threads on boot and maps them with environment-scoped ids", async () => {
    const calls: string[] = [];
    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { method?: string; params?: { name?: string } };
      calls.push(body.method === "tools/call" ? `tools/call:${body.params?.name}` : String(body.method));
      res.setHeader("content-type", "application/json");
      if (body.method === "events/list") {
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { events: [] } }));
        return;
      }
      if (body.method === "tools/call") {
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              structuredContent: {
                threads: [{ threadId: "thread:snap", title: "Boot thread", status: "working" }],
              },
            },
          }),
        );
        return;
      }
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { cursor: "c1", events: [], truncated: false, hasMore: false } }));
    });
    await new Promise<void>((resolve) => server.listen(18991, "127.0.0.1", resolve));
    const events: StudioEvent[] = [];
    const adapter = startAdapter({
      mcpUrl: "http://127.0.0.1:18991/mcp",
      environmentId: "env-live",
      onEvents: (batch) => events.push(...batch),
      onStatus: () => undefined,
    });
    await adapter.probe();
    await new Promise((resolve) => setTimeout(resolve, 200));
    adapter.stop();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    expect(calls).toContain("tools/call:t3_thread_list");
    expect(events.some((event) => event.type === "agent.state" && event.payload.agentId === "env-live:t3:thread:snap")).toBe(true);
  });
});
