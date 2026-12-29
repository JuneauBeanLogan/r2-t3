import { ResearchError } from "@r2-t3/shared";
import { BoardError } from "./board.ts";
import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { STATION_IDS, type StationId, type StudioEvent } from "@r2-t3/shared";
import { handleT3Webhook, type WebhookConfig } from "@r2-t3/t3-adapter";
import { StudioBus, TransitionError } from "./bus.ts";
import { rebalanceFleet } from "./fleet.ts";
import { runMissionChain } from "./missionChain.ts";
import { normalizeEvent, NormalizeError } from "./normalize.ts";
import { createStreams } from "./streams.ts";
import { publicAgent, redactEvent, redactState, type PublicDisplay } from "./views.ts";

export { redactEvent, redactState } from "./views.ts";

export interface ServerOptions {
  port: number;
  host?: string;
  bus: StudioBus;
  webhook: WebhookConfig;
  token?: string;
  readToken?: string;
  writeToken?: string;
  origins?: string[];
  display?: PublicDisplay;
  demoBurst?: () => { ok: true; durationMs: number };
}

const MAX_BODY_BYTES = 256 * 1024;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function matches(token: string, presented: string): boolean {
  if (!token || !presented) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(presented);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  if (Number(req.headers["content-length"] ?? 0) <= MAX_BODY_BYTES) {
    // Returning from the default async iterator destroys the underlying socket
    // before a chunked sender can receive our 413. Drain without buffering.
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) break;
      chunks.push(chunk);
    }
    if (bytes <= MAX_BODY_BYTES) return Buffer.concat(chunks, bytes).toString("utf8");
  }
  req.resume();
  throw new HttpError(413, "body too large");
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readBody(req);
  const value: unknown = JSON.parse(raw);
  if (!value || Array.isArray(value) || typeof value !== "object") {
    throw new HttpError(400, "body must be a JSON object");
  }
  return value as Record<string, unknown>;
}

// Public producers cannot claim the signed adapter's identity or mutate T3 state.
// Independent bots can still publish their own observations alongside live T3.
function checkIngest(event: StudioEvent, bus: StudioBus) {
  if (event.source === "t3-adapter" || event.id.startsWith("t3-")) {
    throw new HttpError(403, "reserved T3 source or event id");
  }
  if (event.type === "agent.message" && event.payload.nudge) {
    throw new HttpError(403, "use the nudge endpoint");
  }
  if (bus.store.mode === "simulator") return;
  if (
    event.source === "simulator" || event.source === "t3-thread" ||
    (event.type !== "agent.message" && event.type !== "agent.state") ||
    (event.type === "agent.state" && (event.payload.kind === "t3-thread" || event.payload.threadId)) ||
    event.payload.agentId.startsWith("t3-") ||
    bus.store.agents.get(event.payload.agentId)?.kind === "t3-thread"
  ) {
    throw new HttpError(409, "T3 is read-only");
  }
}

export function startServer(options: ServerOptions) {
  const { bus, port, webhook, demoBurst } = options;
  const host = options.host ?? "127.0.0.1";
  const origins = options.origins ?? ["http://127.0.0.1:5173", "http://localhost:5173"];
  const fallback = options.token?.trim() ?? "";
  const readToken = options.readToken?.trim() || fallback;
  const writeToken = options.writeToken?.trim() || fallback;
  const snapshot = () => redactState(bus.snapshot(), options.display);
  const streams = createStreams(bus, options.display);

  const server = createServer(async (req, res) => {
    res.setHeader("cache-control", "no-store");
    res.setHeader("vary", "Origin");
    res.setHeader("x-content-type-options", "nosniff");
    try {
      const path = new URL(req.url ?? "/", "http://localhost");
      const origin = req.headers.origin;
      if (origin !== undefined) {
        if (!origins.includes(origin) || origin === "null" || origin === "*") {
          throw new HttpError(403, "origin is not allowed");
        }
        res.setHeader("access-control-allow-origin", origin);
      }
      if (req.method === "OPTIONS") {
        if (!origin) throw new HttpError(403, "origin is required");
        res.writeHead(204, {
          "access-control-allow-methods": "GET,POST,OPTIONS",
          "access-control-allow-headers": "content-type,authorization,last-event-id",
        });
        res.end();
        return;
      }

      if (req.method === "GET" && path.pathname === "/api/health") {
        sendJson(res, 200, { ok: true, mode: bus.store.mode, updatedAt: bus.store.updatedAt, journal: bus.journalHealth });
        return;
      }

      if (req.method === "POST" && path.pathname === "/api/webhooks/t3") {
        if (!webhook.secret) throw new HttpError(401, "webhook secret is not configured");
        if (bus.store.mode === "simulator") throw new HttpError(409, "T3 is not configured");
        const result = handleT3Webhook({ rawBody: await readBody(req), headers: req.headers, config: webhook });
        if (result.status === 200) {
          if (result.events) bus.publishBatch(result.events);
        }
        sendJson(res, result.status, result.body);
        return;
      }

      const presented = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1] ?? "";
      if (!matches(writeToken, presented)) {
        if (!matches(readToken, presented)) throw new HttpError(401, "unauthorized");
        if (req.method !== "GET") throw new HttpError(403, "write scope required");
      }

      if (req.method === "GET" && path.pathname === "/api/state") {
        sendJson(res, 200, snapshot());
        return;
      }
      if (req.method === "GET" && path.pathname === "/api/events") {
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-store, no-transform",
          "x-accel-buffering": "no",
        });
        const cursor = req.headers["last-event-id"];
        streams.open(res, typeof cursor === "string" ? cursor : null, path.searchParams.get("view") === "snapshot");
        return;
      }
      if (path.pathname === "/api/research/digests" && req.method === "GET") {
        sendJson(res, 200, { digests: bus.researchDigests() });
        return;
      }
      if (path.pathname === "/api/board/cards" && req.method === "GET") {
        if (bus.store.mode !== "simulator") throw new HttpError(409, "T3 is read-only");
        sendJson(res, 200, { cards: bus.boardCards() });
        return;
      }
      if (req.method !== "POST") throw new HttpError(404, "not found");

      if (path.pathname === "/api/ingest") {
        const input = normalizeEvent(await readJson(req));
        checkIngest(input, bus);
        const event = bus.publish(input);
        sendJson(res, 202, { event: redactEvent(event), state: snapshot() });
        return;
      }

      if (bus.store.mode !== "simulator") throw new HttpError(409, "T3 is read-only");
      if (path.pathname === "/api/research/digests") {
        sendJson(res, 201, bus.updateResearch("add", undefined, await readJson(req)));
        return;
      }
      const research = /^\/api\/research\/digests\/([a-zA-Z0-9_-]+)\/(status|pitch)$/.exec(path.pathname);
      if (research) {
        const action = research[2] === "pitch" ? "pitch" : (await readJson(req)).status;
        if (research[2] === "status" && action !== "reviewed" && action !== "dismissed") {
          throw new HttpError(400, "Invalid digest status");
        }
        sendJson(res, action === "pitch" ? 201 : 200, bus.updateResearch(action as "pitch" | "reviewed" | "dismissed", research[1]));
        return;
      }
      if (path.pathname === "/api/board/cards") {
        sendJson(res, 201, { card: bus.postBoardCard(await readJson(req)) });
        return;
      }
      if (path.pathname === "/api/demo/burst") {
        if (!demoBurst) throw new HttpError(409, "demo burst is unavailable");
        sendJson(res, 202, demoBurst());
        return;
      }
      if (path.pathname === "/api/mission/chain") {
        const result = await runMissionChain(bus);
        sendJson(res, 202, { ...result, state: snapshot() });
        return;
      }
      if (path.pathname === "/api/fleet/rebalance") {
        const { nodeId } = await readJson(req);
        const fleet = rebalanceFleet(bus, typeof nodeId === "string" ? nodeId : "");
        sendJson(res, 200, { fleet, state: snapshot() });
        return;
      }

      const nudge = path.pathname.match(/^\/api\/agents\/([^/]+)\/nudge$/);
      if (nudge) {
        const agentId = decodeURIComponent(nudge[1]!);
        const { text, channel = "text" } = await readJson(req);
        if (typeof text !== "string" || !text.trim()) throw new HttpError(400, "text is required");
        if (channel !== "voice" && channel !== "text") throw new HttpError(400, "unknown channel");
        if (!bus.store.agents.has(agentId)) throw new HttpError(404, "unknown agent");
        const agent = bus.nudge(agentId, text.trim(), channel);
        sendJson(res, 200, { agent: publicAgent(agent), state: snapshot() });
        return;
      }

      const approval = path.pathname.match(/^\/api\/approvals\/([^/]+)$/);
      if (approval) {
        const approvalId = decodeURIComponent(approval[1]!);
        const { decision } = await readJson(req);
        if (decision !== "approve" && decision !== "deny") throw new HttpError(400, "decision must be approve or deny");
        const current = bus.store.approvals.get(approvalId);
        if (!current) throw new HttpError(404, "unknown approval");
        if (current.status !== "pending") throw new HttpError(409, "approval already closed");
        bus.publish({
          type: "approval.resolved",
          source: "studio-bus",
          payload: { approvalId, decision, resolution: decision === "approve" ? "approved" : "denied", actor: "operator" },
        });
        sendJson(res, 200, { state: snapshot() });
        return;
      }

      const control = path.pathname.match(/^\/api\/computer\/([^/]+)\/control$/);
      if (control) {
        const stationId = decodeURIComponent(control[1]!) as StationId;
        if (!STATION_IDS.includes(stationId)) throw new HttpError(404, "unknown station");
        const { action } = await readJson(req);
        if (action !== "pause" && action !== "takeover" && action !== "handback" && action !== "resume") {
          throw new HttpError(400, "unknown action");
        }
        bus.publish({ type: "computer.control", source: "studio-bus", payload: { stationId, action, actor: "operator" } });
        sendJson(res, 200, { state: snapshot() });
        return;
      }
      throw new HttpError(404, "not found");
    } catch (error) {
      if (res.headersSent || res.destroyed) {
        res.destroy();
      } else if (error instanceof HttpError || error instanceof TransitionError || error instanceof BoardError || error instanceof ResearchError) {
        sendJson(res, error.status, { error: error.message });
      } else if (error instanceof NormalizeError) {
        sendJson(res, 400, { error: error.message });
      } else if (error instanceof SyntaxError || error instanceof URIError || error instanceof TypeError) {
        sendJson(res, 400, { error: "invalid request" });
      } else {
        console.error("Studio Bus request failed");
        sendJson(res, 500, { error: "internal error" });
      }
    }
  });
  server.once("close", streams.dispose);
  server.listen(port, host);
  return server;
}
