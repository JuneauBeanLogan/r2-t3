import { isIPv4 } from "node:net";
import {
  hasText,
  isMilestoneType,
  isOccurrence,
  isRecord,
  isTimestamp,
  type McpEventOccurrence,
  type T3MilestoneType,
} from "./types.ts";

export interface McpClientOptions {
  mcpUrl: string;
  token?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

const PROTOCOL_VERSION = "2026-07-28";
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_LIST_MS = 60_000;
const LIVE_STATUSES = ["queued", "preparing", "starting", "running", "waiting"] as const;

// Keep the read-only boundary here. In particular, t3_thread_read can mark
// a child result as delivered, and environmentId would target a linked peer.
type ReadRequest =
  | { method: "events/list" }
  | {
      method: "events/poll";
      name: T3MilestoneType;
      cursor: string | null;
      maxEvents: number;
      arguments: { includeSubagentChildren: true };
    }
  | {
      method: "tools/call";
      name: "t3_thread_list";
      arguments: { allProjects: true; limit: number; cursor?: number; statuses?: typeof LIVE_STATUSES };
    };

export interface EventPage {
  cursor: string;
  truncated: boolean;
  hasMore: boolean;
  events: McpEventOccurrence[];
  nextPollMs: number;
}

class McpError extends Error {}

export function validateMcpUrl(mcpUrl: string): URL {
  if (!/^https?:\/\/[^/\\\s@?#]+\/mcp\/?$/i.test(mcpUrl) || !URL.canParse(mcpUrl)) throw new McpError("Invalid T3 MCP URL");
  const url = new URL(mcpUrl);
  if (url.username || url.password || url.href.includes("?") || url.href.includes("#")) {
    throw new McpError("Invalid T3 MCP URL. Remove credentials, query parameters and fragments.");
  }
  const local =
    url.hostname === "localhost" ||
    url.hostname === "[::1]" ||
    (isIPv4(url.hostname) && url.hostname.startsWith("127."));
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new McpError("T3 MCP requires HTTPS outside loopback");
  }
  if (url.pathname !== "/mcp" && url.pathname !== "/mcp/") {
    throw new McpError("Invalid T3 MCP URL. Use the /mcp endpoint.");
  }
  url.pathname = "/mcp";
  return url;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // SyntaxError sometimes includes fragments of the response.
    throw new McpError("Invalid T3 MCP JSON");
  }
}

function rpcResult(value: unknown, id: number): Record<string, unknown> {
  if (!isRecord(value) || value.jsonrpc !== "2.0" || value.id !== id) {
    throw new McpError("Invalid T3 MCP response");
  }
  if (isRecord(value.error) && typeof value.error.code === "number") {
    throw new McpError(`T3 MCP error ${value.error.code}`);
  }
  if (value.error != null || !isRecord(value.result)) throw new McpError("Missing T3 MCP result");
  return value.result;
}

async function readRpc(response: Response, id: number): Promise<Record<string, unknown>> {
  const sse = response.headers.get("content-type")?.includes("text/event-stream");
  const reader = response.body?.getReader();
  if (!reader) throw new McpError("Empty T3 MCP response");
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      bytes += value?.byteLength ?? 0;
      if (bytes > MAX_RESPONSE_BYTES) throw new McpError("T3 MCP response too large");
      text += decoder.decode(value, { stream: !done });
      if (sse) {
        // Ignore notifications and return as soon as our response arrives.
        // A server need not close the SSE stream after returning a result.
        const frames = text.split(/\r?\n\r?\n/);
        text = done ? "" : (frames.pop() ?? "");
        for (const frame of frames) {
          const data = frame
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart())
            .join("\n");
          if (!data) continue;
          const message = parseJson(data);
          if (isRecord(message) && message.id === id) return rpcResult(message, id);
        }
      }
      if (done) break;
    }
    if (sse) throw new McpError("Missing T3 MCP SSE result");
    return rpcResult(parseJson(text), id);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function threadListResult(result: Record<string, unknown>): Record<string, unknown> {
  if (result.isError) throw new McpError("T3 thread list failed");
  if (isRecord(result.structuredContent)) return result.structuredContent;
  if (Array.isArray(result.content)) {
    const item = result.content.find((entry) => isRecord(entry) && entry.type === "text");
    if (isRecord(item) && hasText(item.text)) {
      const decoded = parseJson(item.text);
      if (isRecord(decoded)) return decoded;
    }
  }
  throw new McpError("Missing T3 thread list");
}

export class T3McpClient {
  private nextId = 1;

  constructor(private readonly options: McpClientOptions) {}

  async #call({ method, ...params }: ReadRequest): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-method": method,
      "mcp-protocol-version": PROTOCOL_VERSION,
    };
    if (this.options.token) headers.authorization = `Bearer ${this.options.token}`;
    if ("name" in params) headers["mcp-name"] = params.name;
    const timeout = AbortSignal.timeout(this.options.timeoutMs ?? 10_000);
    const signal = this.options.signal ? AbortSignal.any([this.options.signal, timeout]) : timeout;

    try {
      const response = await fetch(validateMcpUrl(this.options.mcpUrl), {
        method: "POST",
        headers,
        signal,
        redirect: "error",
        body: JSON.stringify({
          jsonrpc: "2.0", id, method,
          params: {
            ...params,
            _meta: {
              "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
              "io.modelcontextprotocol/clientCapabilities": {
                extensions: { "io.modelcontextprotocol/events": {} },
              },
              "io.modelcontextprotocol/clientInfo": { name: "r2-t3", version: "0.1.0" },
            },
          },
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new McpError(`T3 MCP ${method} HTTP ${response.status}`);
      }
      return await readRpc(response, id);
    } catch (error) {
      if (error instanceof McpError) throw error;
      throw new McpError(`T3 MCP ${method} ${timeout.aborted ? "timed out" : "failed"}`);
    }
  }

  async listEvents(): Promise<T3MilestoneType[]> {
    // Workflow events are offered only while Labs → Workflows is enabled.
    const { events } = await this.#call({ method: "events/list" });
    if (!Array.isArray(events)) throw new McpError("Invalid T3 event list");
    const names = new Set<T3MilestoneType>();
    for (const event of events) {
      if (isRecord(event) && isMilestoneType(event.name) &&
          Array.isArray(event.delivery) && event.delivery.includes("poll")) {
        names.add(event.name);
      }
    }
    if (!names.size) throw new McpError("No supported T3 events available for polling");
    return [...names];
  }

  async listThreads(): Promise<Array<Record<string, unknown>>> {
    return (await this.threadSnapshot()).threads;
  }

  async threadSnapshot(options: { liveOnly?: boolean; includeTitles?: boolean } = {}) {
    const rows = new Map<string, Record<string, unknown>>();
    const deadline = Date.now() + MAX_LIST_MS;
    let cursor: number | undefined;
    let initialTotal: number | undefined;
    let stable = true;
    while (true) {
      const result = await this.#call({
        method: "tools/call", name: "t3_thread_list",
        arguments: {
          allProjects: true, limit: 100, cursor,
          statuses: options.liveOnly ? LIVE_STATUSES : undefined,
        },
      });
      const { threads, total, nextCursor } = threadListResult(result);
      if (!Array.isArray(threads) || typeof total !== "number" || !Number.isSafeInteger(total) || total < 0) {
        throw new McpError("Invalid T3 thread list");
      }
      initialTotal ??= total;
      if (total !== initialTotal) stable = false;
      for (const row of threads) {
        if (
          !isRecord(row) || !hasText(row.threadId) || !isTimestamp(row.updatedAt) || !hasText(row.status) ||
          (row.waitingForInput !== undefined && typeof row.waitingForInput !== "boolean")
        ) {
          throw new McpError("Invalid T3 thread");
        }
        if (rows.has(row.threadId)) stable = false;
        // Keep only the fields we actually consume while paging. Listings can
        // include titles, links, command descriptions and unrelated metadata.
        rows.set(row.threadId, {
          threadId: row.threadId, status: row.status, updatedAt: row.updatedAt,
          waitingForInput: row.waitingForInput, blockedOnThreadWait: row.blockedOnThreadWait,
          settled: row.settled, snoozed: row.snoozed,
          model: row.model,
          ...(options.includeTitles && hasText(row.title) ? { title: row.title.trim() } : {}),
        });
      }
      // The byte budget can cut a page short. Only nextCursor tells us
      // where to resume, including pages with no visible threads.
      if (nextCursor === null) break;
      if (typeof nextCursor !== "number" || !Number.isSafeInteger(nextCursor) ||
          nextCursor <= (cursor ?? 0) || nextCursor >= total) {
        throw new McpError("Invalid T3 thread list cursor");
      }
      // Listings use offsets in a changing collection. A partial or shifting
      // scan may update known rows, but must never retire missing threads.
      if (nextCursor >= initialTotal || Date.now() >= deadline) {
        stable = false;
        break;
      }
      cursor = nextCursor;
    }
    return {
      threads: [...rows.values()],
      // T3 counts index entries without a readable thread shell. A stable
      // cursor can reach the end with fewer rows than total. Such a page
      // sequence is healthy, but it cannot establish which rows were archived.
      complete: !options.liveOnly && stable && rows.size <= initialTotal,
      ...(rows.size < initialTotal && { sparse: true }),
    };
  }

  async poll(name: T3MilestoneType, cursor: string | null): Promise<EventPage> {
    const result = await this.#call({
      method: "events/poll", name, cursor, maxEvents: 100,
      // t3_thread_list includes child threads by default. Keep both views aligned.
      arguments: { includeSubagentChildren: true },
    });
    const { events, truncated, hasMore, nextPollMs } = result;
    if (
      !hasText(result.cursor) || typeof truncated !== "boolean" || typeof hasMore !== "boolean" ||
      typeof nextPollMs !== "number" || !Number.isSafeInteger(nextPollMs) || nextPollMs < 0 ||
      !Array.isArray(events) || events.length > 100 ||
      !events.every(isOccurrence) || events.some((item) => item.name !== name)
    ) {
      throw new McpError("Invalid T3 poll response");
    }
    if (hasMore && (!events.length || result.cursor === cursor)) {
      throw new McpError("T3 poll cursor did not advance");
    }
    return { cursor: result.cursor, truncated, hasMore, events, nextPollMs };
  }
}
