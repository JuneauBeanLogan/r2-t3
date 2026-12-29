import { researchExamples } from "@r2-t3/shared";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { environmentIdFromUrl, startAdapter, parseEnvironments, type AdapterHandle, type EnvironmentConfig } from "@r2-t3/t3-adapter";
import type { EnvironmentHealth, StudioEvent } from "@r2-t3/shared";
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

export function journalLayout(env: EnvironmentConfig & { STUDIO_BUS_LOG?: string }) {
  const sources = parseEnvironments(env);
  const fleet = env.T3_MCP_ENVIRONMENTS !== undefined || env.T3_MCP_URLS !== undefined;
  const base = env.STUDIO_BUS_LOG?.trim() || ".r2-t3/studio-bus";
  // Reordering hosts or rotating credentials preserves progress. Changing
  // membership starts a separate journal so removed hosts cannot leak rows.
  const identities = sources.map(({ mcpUrl, environmentId }) =>
    JSON.stringify([environmentIdFromUrl(mcpUrl), environmentId]));
  const digest = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 24);
  const logPath = fleet
    ? base.replace(/\.jsonl$/, "") + ".fleet-" + digest(JSON.stringify([...identities].sort())) + ".jsonl"
    : journalPath(base, sources[0]?.mcpUrl, sources[0]?.environmentId);
  return { logPath, suffixes: identities.map(identity => fleet ? "." + digest(identity) : ""), sources, fleet };
}

export async function startStudio(env: NodeJS.ProcessEnv) {
  const port = Number(env.STUDIO_BUS_PORT ?? 8787);
  const host = env.STUDIO_BUS_HOST?.trim() || "127.0.0.1";
  const { logPath, suffixes, sources, fleet } = journalLayout(env);
  const showTitles = sources.length > 0 && env.T3_SHOW_TITLES === "1";
  if (showTitles && !["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("Titles require a local bus");
  }
  const bus = new StudioBus({ mode: sources.length ? "t3-degraded" : "simulator", logPath, retention: env, reportJournal: true });
  const display: PublicDisplay = {};
  const titles = new Map<string, string>();
  if (showTitles) display.titles = titles;
  const monitors = sources.map((source, index) => {
    const suffix = suffixes[index]!;
    const checkpoint = readCheckpoint(logPath, suffix, bus.journalPosition);
    const health: EnvironmentHealth = {
      environmentId: source.environmentId, label: source.label, status: "degraded",
      historyGapAt: checkpoint.historyGapAt,
    };
    if (health.historyGapAt && (!display.historyGapAt || health.historyGapAt > display.historyGapAt)) {
      display.historyGapAt = health.historyGapAt;
    }
    return { source, suffix, health, checkpoint };
  });
  if (fleet) bus.environments = monitors.map(m => m.health);
  const simulator = sources.length ? undefined : new Simulator(bus);
  if (simulator && !bus.researchDigests().length) {
    for (const digest of researchExamples()) bus.updateResearch("add", digest.id, { ...digest });
  }
  const server = startServer({
    port, host, bus, display,
    token: env.STUDIO_BUS_TOKEN,
    readToken: env.STUDIO_BUS_READ_TOKEN,
    writeToken: env.STUDIO_BUS_WRITE_TOKEN,
    origins: env.STUDIO_BUS_ORIGINS?.split(",").map((item) => item.trim()).filter(Boolean),
    webhook: { secret: fleet ? undefined : env.T3_WEBHOOK_SECRET?.trim(), environmentId: sources[0]?.environmentId },
    demoBurst: simulator && (() => simulator.burst()),
  });
  await once(server, "listening");

  const adapters = new Map<string, AdapterHandle>();
  for (const { source, suffix, health, checkpoint } of monitors) {
    const scope = fleet ? source.environmentId : undefined;
    const ownedTitles = new Set<string>();
    let changed = false;
    let lastError: string | undefined;
    function identify(events: StudioEvent[]) {
      if (!scope) return;
      for (const event of events) {
        if (event.type === "agent.state" || event.type === "thread.milestone") event.payload.environmentId = scope;
      }
    }
    adapters.set(source.environmentId, startAdapter({
      ...source,
      initialCursors: checkpoint.cursors,
      onCursors: cursors => writeCheckpoint(logPath, { cursors, historyGapAt: health.historyGapAt }, suffix, bus.journalPosition),
      onGap: () => {
        display.historyGapAt = health.historyGapAt = new Date().toISOString();
        if (health.status === "live") health.status = "stale";
        if (!monitors.some(m => m.health.status === "live")) bus.setMode("t3-degraded");
        else bus.refreshView();
        changed = true;
      },
      onThreadTitles: showTitles ? (incoming, complete) => {
        if (complete) {
          for (const id of ownedTitles) {
            if (!incoming.has(id)) {
              titles.delete(id);
              ownedTitles.delete(id);
              changed = true;
            }
          }
        }
        for (const [id, title] of incoming) {
          const safe = title.replace(/[\p{Cc}\p{Bidi_Control}]/gu, " ").trim().slice(0, 180);
          if (safe === (titles.get(id) ?? "")) continue;
          changed = true;
          if (safe) {
            titles.set(id, safe);
            ownedTitles.add(id);
          } else {
            titles.delete(id);
            ownedTitles.delete(id);
          }
        }
      } : undefined,
      onEvents: events => {
        identify(events);
        bus.publishBatch(events);
      },
      onSnapshot: rows => {
        identify(rows);
        bus.reconcileThreads(rows, scope);
      },
      onFailure: summary => { lastError = summary; },
      onStatus: status => {
        if (status === "live") {
          lastError = undefined;
          if (fleet) {
            health.lastSyncAt = new Date().toISOString();
            changed = true;
          }
        }
        changed ||= health.status !== status || health.lastError !== lastError;
        health.status = status;
        health.lastError = lastError;
        const mode = monitors.some(m => m.health.status === "live") ? "t3-live" : "t3-degraded";
        if (changed && bus.store.mode === mode) bus.refreshView();
        else bus.setMode(mode);
        changed = false;
      },
    }));
  }
  const adapter = adapters.size === 1 ? adapters.values().next().value : undefined;
  server.once("close", () => {
    for (const handle of adapters.values()) handle.stop();
    simulator?.stop();
  });
  try {
    simulator?.start();
  } catch (error) {
    server.close();
    throw error;
  }
  const close = () => {
    for (const handle of adapters.values()) handle.stop();
    simulator?.stop();
    server.close();
    server.closeAllConnections();
  };
  return { server, bus, adapter, adapters, close };
}
