import type { StudioEvent } from "@r2-t3/shared";
import { mapOccurrence, mapThreadSnapshot } from "./map.ts";
import { T3McpClient } from "./mcp.ts";
import type { T3MilestoneType } from "./types.ts";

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
  let names: T3MilestoneType[] = [];
  let discoverAt = 0;
  let active: Promise<boolean> | undefined;

  // The startup probe and the poll loop must agree on whether the adapter is live.
  function probe(): Promise<boolean> {
    if (stopped) return Promise.resolve(false);
    if (!active) {
      if (timer) clearTimeout(timer);
      active = tick().finally(() => { active = undefined; });
    }
    return active;
  }

  async function reconcileSnapshot(): Promise<void> {
    const threads = await client.listThreads();
    const mapped = threads.flatMap((thread) => mapThreadSnapshot(thread, environmentId));
    if (mapped.length) options.onEvents(mapped);
  }

  async function reconcile(name: string): Promise<void> {
    const boot = await client.poll(name, null);
    const mapped = boot.events.flatMap((occurrence) => mapOccurrence(occurrence, { environmentId }));
    if (mapped.length) options.onEvents(mapped);
    cursors.set(name, boot.cursor);
  }

  async function tick(): Promise<boolean> {
    try {
      if (Date.now() >= discoverAt) {
        names = await client.listEvents();
        await reconcileSnapshot();
        discoverAt = Date.now() + 5 * 60_000;
      }
      for (const name of names) {
        if (stopped) return false;
        if (!cursors.has(name)) {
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
      options.onStatus("live");
      return true;
    } catch {
      // Rediscover after a disabled event (-32023), preserving accepted cursors.
      discoverAt = 0;
      options.onStatus("stale");
      return false;
    } finally {
      if (!stopped) timer = setTimeout(() => void probe(), 2500);
    }
  }

  void probe();

  return {
    probe,
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
