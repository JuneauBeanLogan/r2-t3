import { createHash } from "node:crypto";
import { once } from "node:events";
import { environmentIdFromUrl, startAdapter, validateMcpUrl } from "@r2-t3/t3-adapter";
import { StudioBus } from "./bus.ts";
import { readCheckpoint, writeCheckpoint } from "./checkpoint.ts";
import type { PublicDisplay } from "./views.ts";
import { startServer } from "./server.ts";
import { Simulator } from "./simulator.ts";

// A custom base path must be just as isolated as the default. Never replay
// a legacy mixed log into a live session, even after a configuration change.
export function journalPath(base: string, mcpUrl?: string, environmentId?: string): string {
  const scope = mcpUrl
    ? "t3-" + createHash("sha256")
        .update(JSON.stringify([environmentIdFromUrl(mcpUrl), environmentId]))
        .digest("hex").slice(0, 24)
    : "simulator";
  return `${base.replace(/\.jsonl$/, "")}.${scope}.jsonl`;
}

export async function startStudio(env: NodeJS.ProcessEnv) {
  const port = Number(env.STUDIO_BUS_PORT ?? 8787);
  const host = env.STUDIO_BUS_HOST?.trim() || "127.0.0.1";
  const configured = env.T3_MCP_URL?.trim();
  const mcpUrl = configured && validateMcpUrl(configured).href;
  const showTitles = !!mcpUrl && env.T3_SHOW_TITLES === "1";
  if (showTitles && !["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("Titles require a local bus");
  }
  const environmentId = mcpUrl ? env.T3_ENVIRONMENT_ID?.trim() || environmentIdFromUrl(mcpUrl) : undefined;
  const logPath = journalPath(env.STUDIO_BUS_LOG?.trim() || ".r2-t3/studio-bus", mcpUrl, environmentId);
  const bus = new StudioBus({ mode: mcpUrl ? "t3-degraded" : "simulator", logPath });
  const checkpoint = mcpUrl ? readCheckpoint(logPath) : undefined;
  const display: PublicDisplay = { historyGapAt: checkpoint?.historyGapAt };
  if (showTitles) display.titles = new Map();
  let renamed = false;
  const simulator = mcpUrl ? undefined : new Simulator(bus);
  const server = startServer({
    port, host, bus, display,
    token: env.STUDIO_BUS_TOKEN,
    readToken: env.STUDIO_BUS_READ_TOKEN,
    writeToken: env.STUDIO_BUS_WRITE_TOKEN,
    origins: env.STUDIO_BUS_ORIGINS?.split(",").map((item) => item.trim()).filter(Boolean),
    webhook: { secret: env.T3_WEBHOOK_SECRET?.trim(), environmentId },
    demoBurst: simulator && (() => simulator.burst()),
  });
  await once(server, "listening");

  // Serve the degraded snapshot immediately. Reachability alone cannot prove
  // that discovery, polling and a complete thread reconciliation succeeded.
  const adapter = mcpUrl ? startAdapter({
    mcpUrl,
    token: env.T3_MCP_TOKEN?.trim(),
    environmentId,
    initialCursors: checkpoint?.cursors,
    onCursors: (cursors) => writeCheckpoint(logPath, { cursors, historyGapAt: display.historyGapAt }),
    onGap: () => {
      display.historyGapAt = new Date().toISOString();
      bus.setMode("t3-degraded");
    },
    onThreadTitles: display.titles ? (titles, complete) => {
      const previous = display.titles!;
      const next = new Map(complete ? undefined : previous);
      for (const [id, title] of titles) {
        // Titles stay out of the journal and the adapter's stable event IDs.
        const safe = title.replace(/[\p{Cc}\p{Bidi_Control}]/gu, " ").trim().slice(0, 180);
        if (safe) next.set(id, safe);
        else next.delete(id);
        if (bus.store.agents.has(id) && previous.get(id) !== next.get(id)) renamed = true;
      }
      if (complete && next.size < previous.size) renamed = true;
      display.titles = next;
    } : undefined,
    onEvents: (events) => bus.publishBatch(events),
    onSnapshot: (rows) => bus.reconcileThreads(rows),
    onStatus: (status) => {
      const mode = status === "live" ? "t3-live" : "t3-degraded";
      // A title-only change need not advance the T3 status or its journal ID.
      if (renamed && bus.store.mode === mode) bus.refreshView();
      else bus.setMode(mode);
      renamed = false;
    },
  }) : undefined;
  server.once("close", () => {
    adapter?.stop();
    simulator?.stop();
  });
  try {
    simulator?.start();
  } catch (error) {
    server.close();
    throw error;
  }
  const close = () => {
    adapter?.stop();
    simulator?.stop();
    server.close();
    server.closeAllConnections();
  };
  return { server, bus, adapter, close };
}
