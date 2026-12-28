import type { StudioEvent } from "@r2-t3/shared";
import { mapOccurrence, mapThreadSnapshot } from "./map.ts";
import { T3McpClient } from "./mcp.ts";
import { T3_MILESTONE_TYPES } from "./types.ts";

export interface AdapterOptions {
  mcpUrl: string;
  token?: string;
  webhookSecret?: string;
  environmentId?: string;
  onEvents: (events: StudioEvent[]) => void;
  onStatus: (status: "live" | "degraded" | "stale") => void;
}

export interface AdapterHandle {
  probe: () => Promise<boolean>;
  stop: () => void;
}

export function environmentIdFromUrl(mcpUrl: string): string {
  try {
    const url = new URL(mcpUrl);
    return `${url.host}${url.pathname}`.replace(/[^a-zA-Z0-9._-]+/g, "_");
  } catch {
    return "t3";
  }
}

export function startAdapter(options: AdapterOptions): AdapterHandle {
  const environmentId = options.environmentId ?? environmentIdFromUrl(options.mcpUrl);
  const client = new T3McpClient(
    options.token ? { mcpUrl: options.mcpUrl, token: options.token } : { mcpUrl: options.mcpUrl },
  );
  const cursors = new Map<string, string | null>();
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let failures = 0;
  let reconciled = false;

  async function probe(): Promise<boolean> {
    try {
      await client.listEvents();
      failures = 0;
      options.onStatus("live");
      return true;
    } catch (error) {
      console.warn("t3-adapter probe failed", error);
      options.onStatus("stale");
      return false;
    }
  }

  async function reconcileSnapshot(): Promise<void> {
    try {
      const threads = await client.listThreads(environmentId);
      const mapped = threads.flatMap((thread) => mapThreadSnapshot(thread, environmentId));
      if (mapped.length) options.onEvents(mapped);
    } catch (error) {
      console.warn("t3-adapter thread snapshot failed", error);
    }
  }

  async function reconcile(name: string): Promise<void> {
    const boot = await client.poll(name, null);
    const mapped = boot.events.flatMap((occurrence) => mapOccurrence(occurrence, { environmentId }));
    if (mapped.length) options.onEvents(mapped);
    cursors.set(name, boot.cursor);
  }

  async function tick(): Promise<void> {
    if (stopped) return;
    try {
      if (!reconciled) {
        await reconcileSnapshot();
      }
      for (const name of T3_MILESTONE_TYPES) {
        if (!reconciled || !cursors.has(name)) {
          await reconcile(name);
          continue;
        }
        let cursor = cursors.get(name) ?? null;
        let hasMore = true;
        while (hasMore && !stopped) {
          const page = await client.poll(name, cursor);
          if (page.truncated) {
            console.warn(`t3-adapter cursor gap for ${name}; reconciling snapshot`);
            await reconcileSnapshot();
            await reconcile(name);
            break;
          }
          const mapped = page.events.flatMap((occurrence) => mapOccurrence(occurrence, { environmentId }));
          if (mapped.length) options.onEvents(mapped);
          cursor = page.cursor;
          cursors.set(name, cursor);
          hasMore = page.hasMore;
        }
      }
      reconciled = true;
      failures = 0;
      options.onStatus("live");
    } catch (error) {
      failures += 1;
      reconciled = false;
      console.warn("t3-adapter poll failed", error);
      options.onStatus(failures >= 1 ? "stale" : "degraded");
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
