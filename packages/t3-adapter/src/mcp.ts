import { T3_MILESTONE_TYPES, type McpEventOccurrence, type T3MilestoneType } from "./types.ts";

export interface McpClientOptions {
  mcpUrl: string;
  token?: string;
}

interface JsonRpcResponse {
  result?: Record<string, unknown>;
  error?: { code: number; message?: string };
}

async function parseRpc(response: Response): Promise<JsonRpcResponse> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    const dataLines = text
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => line.slice(6));
    const last = dataLines.at(-1);
    if (!last) throw new Error("empty MCP SSE response");
    return JSON.parse(last) as JsonRpcResponse;
  }
  return JSON.parse(text) as JsonRpcResponse;
}

export class T3McpClient {
  private nextId = 1;

  constructor(private readonly options: McpClientOptions) {}

  async call(method: string, params: Record<string, unknown>, name?: string): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-method": method,
      "mcp-protocol-version": "2026-07-28",
    };
    if (this.options.token) headers.authorization = `Bearer ${this.options.token}`;
    if (name) headers["mcp-name"] = name;

    const response = await fetch(this.options.mcpUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: this.nextId++,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {
              extensions: { "io.modelcontextprotocol/events": {} },
            },
            "io.modelcontextprotocol/clientInfo": { name: "r2-t3", version: "0.1.0" },
          },
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`T3 MCP ${method} HTTP ${response.status}`);
    }
    const rpc = await parseRpc(response);
    if (rpc.error) {
      throw new Error(`T3 MCP ${method} error ${rpc.error.code}: ${rpc.error.message ?? ""}`);
    }
    return rpc.result ?? {};
  }

  async listEvents(): Promise<T3MilestoneType[]> {
    const { events } = await this.call("events/list", {});
    if (!Array.isArray(events)) throw new Error("Invalid T3 event list");
    // T3 only advertises workflow events while Labs → Workflows is enabled.
    const available = T3_MILESTONE_TYPES.filter((name) =>
      events.some((event) => event?.name === name && Array.isArray(event.delivery) && event.delivery.includes("poll")),
    );
    if (!available.length) throw new Error("No supported T3 events available for polling");
    return available;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const result = await this.call("tools/call", { name, arguments: args }, name);
    if (result.structuredContent && typeof result.structuredContent === "object") {
      return result.structuredContent as Record<string, unknown>;
    }
    const content = Array.isArray(result.content) ? result.content : [];
    const text = content.find((item) => item && typeof item === "object" && (item as { type?: string }).type === "text") as
      | { text?: string }
      | undefined;
    if (text?.text) {
      try {
        return JSON.parse(text.text) as Record<string, unknown>;
      } catch {
        return { text: text.text };
      }
    }
    return result;
  }

  async listThreads(): Promise<Array<Record<string, unknown>>> {
    // environmentId targets a linked T3 environment. Our local ID only scopes mapped events.
    const result = await this.callTool("t3_thread_list", {
      allProjects: true,
      limit: 50,
    });
    if (!Array.isArray(result.threads)) throw new Error("Invalid T3 thread list");
    return result.threads;
  }

  async poll(name: string, cursor: string | null): Promise<{
    cursor: string | null;
    truncated: boolean;
    hasMore: boolean;
    events: McpEventOccurrence[];
    nextPollMs: number;
  }> {
    const result = await this.call(
      "events/poll",
      { name, cursor, maxEvents: 50 },
      name,
    );
    return {
      cursor: typeof result.cursor === "string" ? result.cursor : null,
      truncated: result.truncated === true,
      hasMore: result.hasMore === true,
      events: Array.isArray(result.events) ? (result.events as McpEventOccurrence[]) : [],
      nextPollMs: typeof result.nextPollMs === "number" ? result.nextPollMs : 2000,
    };
  }
}

export { T3_MILESTONE_TYPES };
