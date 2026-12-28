import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { ApprovalDecision, ComputerControlAction, LabState, StationId, StudioEvent } from "@r2-t3/shared";
import { STATION_IDS } from "@r2-t3/shared";
import { handleT3Webhook, type WebhookConfig } from "@r2-t3/t3-adapter";
import { StudioBus, TransitionError } from "./bus.ts";
import { rebalanceFleet } from "./fleet.ts";
import { runMissionChain } from "./missionChain.ts";
import { nowIso } from "./ids.ts";
import { NormalizeError } from "./normalize.ts";

export interface ServerOptions {
  port: number;
  host?: string;
  bus: StudioBus;
  webhook: WebhookConfig;
  token?: string;
  readToken?: string;
  writeToken?: string;
  origins?: string[];
  demoBurst?: () => { ok: true; durationMs: number };
}

function studioFrame(event: StudioEvent, state: LabState): string {
  return `id: ${event.id}\nevent: studio\ndata: ${JSON.stringify({ event: redactEvent(event), state: redactState(state) })}\n\n`;
}

function corsOrigin(req: IncomingMessage, origins: string[]): string | null {
  const origin = req.headers.origin;
  if (!origin) return null;
  return origins.includes(origin) ? origin : null;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  origin: string | null,
): void {
  const data = JSON.stringify(body);
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  if (origin) headers["access-control-allow-origin"] = origin;
  res.writeHead(status, headers);
  res.end(data);
}

function bearer(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7);
}

export function redactState(state: LabState): LabState {
  return {
    ...state,
    agents: state.agents.map((agent) => ({
      ...agent,
      threadId: agent.threadId ? "redacted" : null,
    })),
    milestones: state.milestones.map((milestone) => ({
      ...milestone,
      threadId: milestone.threadId ? "redacted" : null,
      projectId: milestone.projectId ? "redacted" : null,
      workflowRunId: milestone.workflowRunId ? "redacted" : null,
      detail: milestone.detail.replace(/\b(thread|workflow|project)=[^\s·]+/g, "$1=redacted"),
    })),
    approvals: state.approvals.map((approval) => ({
      ...approval,
      command: approval.command.startsWith("click ") ? approval.command : "redacted",
    })),
  };
}

export function redactEvent(event: StudioEvent): StudioEvent {
  if (event.type === "thread.milestone") {
    return {
      ...event,
      payload: {
        ...event.payload,
        threadId: event.payload.threadId ? "redacted" : null,
        projectId: event.payload.projectId ? "redacted" : null,
        workflowRunId: event.payload.workflowRunId ? "redacted" : null,
      },
    };
  }
  if (event.type === "agent.state") {
    return {
      ...event,
      payload: { ...event.payload, threadId: event.payload.threadId ? "redacted" : event.payload.threadId },
    };
  }
  return event;
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function parseJson(raw: string): unknown {
  if (!raw) return {};
  return JSON.parse(raw) as unknown;
}

export function startServer(options: ServerOptions) {
  const { bus, port, webhook, demoBurst } = options;
  const host = options.host ?? "127.0.0.1";
  const origins = options.origins ?? ["http://127.0.0.1:5173", "http://localhost:5173"];
  const fallback = options.token?.trim() ?? "";
  const readToken = options.readToken?.trim() || fallback;
  const writeToken = options.writeToken?.trim() || fallback;
  const clients = new Set<ServerResponse>();

  bus.subscribe((event, state) => {
    const payload = studioFrame(event, state);
    for (const client of clients) client.write(payload);
  });

  const server = createServer(async (req, res) => {
    let origin: string | null = null;
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
      origin = corsOrigin(req, origins);
      if (req.method === "OPTIONS") {
        if (!origin) {
          res.writeHead(403);
          res.end();
          return;
        }
        res.writeHead(204, {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "GET,POST,OPTIONS",
          "access-control-allow-headers": "content-type,authorization,last-event-id,webhook-id,webhook-timestamp,webhook-signature,x-mcp-subscription-id",
        });
        res.end();
        return;
      }

      const publicHealth = req.method === "GET" && url.pathname === "/api/health";
      const webhookIngress = req.method === "POST" && url.pathname === "/api/webhooks/t3";
      if (!publicHealth && !webhookIngress) {
        if (!readToken && !writeToken) {
          sendJson(res, 401, { error: "auth is not configured" }, origin);
          return;
        }
        const presented = bearer(req);
        const write = req.method !== "GET" && req.method !== "HEAD";
        if (write) {
          if (!writeToken || presented !== writeToken) {
            sendJson(res, presented && presented === readToken ? 403 : 401, { error: "write scope required" }, origin);
            return;
          }
        } else if (presented !== readToken && presented !== writeToken) {
          sendJson(res, 401, { error: "unauthorized" }, origin);
          return;
        }
      }

      if (req.method === "GET" && url.pathname === "/api/health") {
        sendJson(res, 200, { ok: true, mode: bus.store.mode, updatedAt: bus.store.updatedAt }, origin);
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/state") {
        sendJson(res, 200, redactState(bus.snapshot()), origin);
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/events") {
        const sseHeaders: Record<string, string> = {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        };
        if (origin) sseHeaders["access-control-allow-origin"] = origin;
        res.writeHead(200, sseHeaders);
        res.write(`event: snapshot\ndata: ${JSON.stringify(redactState(bus.snapshot()))}\n\n`);
        const lastEventId = typeof req.headers["last-event-id"] === "string" ? req.headers["last-event-id"] : null;
        for (const missed of bus.eventsAfter(lastEventId)) {
          res.write(studioFrame(missed, bus.snapshot()));
        }
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/demo/burst") {
        if (bus.store.mode !== "simulator") {
          sendJson(res, 409, { error: "demo burst is simulator-only" }, origin);
          return;
        }
        if (!demoBurst) {
          sendJson(res, 409, { error: "demo burst is unavailable" }, origin);
          return;
        }
        sendJson(res, 202, demoBurst(), origin)
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/mission/chain") {
        if (bus.store.mode !== "simulator") {
          sendJson(res, 409, { error: "mission chain is simulator-only" }, origin);
          return;
        }
        const result = await runMissionChain(bus);
        sendJson(res, 202, { ...result, state: redactState(bus.snapshot()) }, origin);
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/fleet/rebalance") {
        if (bus.store.mode !== "simulator") {
          sendJson(res, 409, { error: "fleet rebalance is simulator-only" }, origin);
          return;
        }
        const body = parseJson(await readBody(req)) as { nodeId?: string };
        const nodeId = typeof body.nodeId === "string" ? body.nodeId : "";
        const fleet = rebalanceFleet(bus, nodeId);
        sendJson(res, 200, { fleet, state: redactState(bus.snapshot()) }, origin);
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/ingest") {
        const body = parseJson(await readBody(req));
        const event = bus.publish(body);
        sendJson(res, 202, { event: redactEvent(event), state: redactState(bus.snapshot()) }, origin);
        return;
      }

      const nudge = url.pathname.match(/^\/api\/agents\/([^/]+)\/nudge$/);
      if (req.method === "POST" && nudge) {
        const agentId = decodeURIComponent(nudge[1]!);
        const body = parseJson(await readBody(req)) as { text?: string; channel?: string };
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!text) {
          sendJson(res, 400, { error: "text is required" }, origin);
          return;
        }
        const at = nowIso();
        bus.store.nudge(agentId, text, at);
        const agent = bus.store.agents.get(agentId)!;
        bus.publish({
          type: "agent.message",
          source: "studio-bus",
          payload: {
            agentId,
            from: "operator",
            text: `${body.channel === "voice" ? "Voice" : "Text"} nudge: ${text}`,
          },
        });
        bus.publish({
          type: "agent.state",
          source: "studio-bus",
          payload: {
            agentId,
            kind: agent.kind,
            stationId: agent.stationId,
            status: agent.status,
            task: text,
            speech: text,
          },
        });
        sendJson(res, 200, { agent: { ...agent, threadId: agent.threadId ? "redacted" : null }, state: redactState(bus.snapshot()) }, origin);
        return;
      }

      const approval = url.pathname.match(/^\/api\/approvals\/([^/]+)$/);
      if (req.method === "POST" && approval) {
        const approvalId = decodeURIComponent(approval[1]!);
        const body = parseJson(await readBody(req)) as { decision?: ApprovalDecision };
        if (body.decision !== "approve" && body.decision !== "deny") {
          sendJson(res, 400, { error: "decision must be approve or deny" }, origin);
          return;
        }
        bus.publish({
          type: "approval.resolved",
          source: "studio-bus",
          payload: {
            approvalId,
            decision: body.decision,
            resolution: body.decision === "approve" ? "approved" : "denied",
            actor: "operator",
          },
        });
        sendJson(res, 200, { state: redactState(bus.snapshot()) }, origin);
        return;
      }

      const control = url.pathname.match(/^\/api\/computer\/([^/]+)\/control$/);
      if (req.method === "POST" && control) {
        const stationId = decodeURIComponent(control[1]!) as StationId;
        if (!(STATION_IDS as readonly string[]).includes(stationId)) {
          sendJson(res, 404, { error: "unknown station" }, origin);
          return;
        }
        const body = parseJson(await readBody(req)) as { action?: ComputerControlAction };
        const action = body.action;
        if (action !== "pause" && action !== "takeover" && action !== "handback" && action !== "resume") {
          sendJson(res, 400, { error: "unknown action" }, origin);
          return;
        }
        bus.publish({
          type: "computer.control",
          source: "studio-bus",
          payload: { stationId, action, actor: "operator" },
        });
        sendJson(res, 200, { state: redactState(bus.snapshot()) }, origin);
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/webhooks/t3") {
        const raw = await readBody(req);
        const result = handleT3Webhook({
          rawBody: raw,
          headers: req.headers,
          config: webhook,
        });
        if (result.status !== 200) {
          sendJson(res, result.status, result.body, origin)
          return;
        }
        if (result.events) {
          for (const event of result.events) bus.publish(event);
        }
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(result.body));
        return;
      }

      sendJson(res, 404, { error: "not found" }, origin);
    } catch (error) {
      if (error instanceof NormalizeError) {
        sendJson(res, 400, { error: error.message }, origin);
        return;
      }
      if (error instanceof TransitionError) {
        sendJson(res, error.status, { error: error.message }, origin);
        return;
      }
      if (error instanceof SyntaxError) {
        sendJson(res, 400, { error: "invalid JSON" }, origin);
        return;
      }
      console.error(error);
      sendJson(res, 500, { error: "internal error" }, origin);
    }
  });

  server.listen(port, host, () => {
    console.log(`studio-bus listening on http://${host}:${port} (${bus.store.mode})`);
  });

  return server;
}
