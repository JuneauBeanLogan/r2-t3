import type { StudioEvent } from "@r2-t3/shared";
import { mapOccurrence } from "./map.ts";
import { T3McpClient } from "./mcp.ts";
import { T3_MILESTONE_TYPES } from "./types.ts";

export interface AdapterOptions {
  mcpUrl: string;
  token?: string;
  webhookSecret?: string;
  onEvents: (events: StudioEvent[]) => void;
  onStatus: (status: "live" | "degraded") => void;
}

export interface AdapterHandle {
  probe: () => Promise<boolean>;
  stop: () => void;
}

export function startAdapter(options: AdapterOptions): AdapterHandle {
  const client = new T3McpClient(
    options.token ? { mcpUrl: options.mcpUrl, token: options.token } : { mcpUrl: options.mcpUrl },
  );
  const cursors = new Map<string, string | null>();
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let failures = 0;

  async function probe(): Promise<boolean> {
    try {
      await client.listEvents();
      failures = 0;
      options.onStatus("live");
      return true;
    } catch (error) {
      console.warn("t3-adapter probe failed", error);
      options.onStatus("degraded");
      return false;
    }
  }

  async function tick(): Promise<void> {
    if (stopped) return;
    try {
      for (const name of T3_MILESTONE_TYPES) {
        let cursor = cursors.has(name) ? (cursors.get(name) ?? null) : null;
        if (!cursors.has(name)) {
          const boot = await client.poll(name, null);
          cursors.set(name, boot.cursor);
          continue;
        }
        let hasMore = true;
        while (hasMore && !stopped) {
          const page = await client.poll(name, cursor);
          if (page.truncated) {
            console.warn(`t3-adapter cursor truncated for ${name}`);
          }
          const mapped = page.events.flatMap((occurrence) => mapOccurrence(occurrence));
          if (mapped.length) options.onEvents(mapped);
          cursor = page.cursor;
          cursors.set(name, cursor);
          hasMore = page.hasMore;
        }
      }
      failures = 0;
      options.onStatus("live");
    } catch (error) {
      failures += 1;
      console.warn("t3-adapter poll failed", error);
      if (failures >= 2) options.onStatus("degraded");
    } finally {
      if (!stopped) timer = setTimeout(() => void tick(), 2500);
    }
  }

  void tick();

  return {
    probe,
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
