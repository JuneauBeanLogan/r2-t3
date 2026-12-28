import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { ApprovalDecision, ComputerControlAction, StationId } from "@r2-t3/shared";
import { STATION_IDS } from "@r2-t3/shared";
import { handleT3Webhook, type WebhookConfig } from "@r2-t3/t3-adapter";
import { StudioBus, TransitionError } from "./bus.ts";
import { nowIso } from "./ids.ts";
import { NormalizeError } from "./normalize.ts";

export interface ServerOptions {
  port: number;
  bus: StudioBus;
  webhook: WebhookConfig;
  demoBurst?: () => { ok: true; durationMs: number };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
  });
  res.end(data);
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
  const clients = new Set<ServerResponse>();

  bus.subscribe((event, state) => {
    const payload = `event: studio\ndata: ${JSON.stringify({ event, state })}\n\n`;
    for (const client of clients) client.write(payload);
  });

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,OPTIONS",
          "access-control-allow-headers": "content-type,authorization,webhook-id,webhook-timestamp,webhook-signature,x-mcp-subscription-id",
        });
        res.end();
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/health") {
        sendJson(res, 200, { ok: true, mode: bus.store.mode, updatedAt: bus.store.updatedAt });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/state") {
        sendJson(res, 200, bus.snapshot());
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/events") {
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
          "access-control-allow-origin": "*",
        });
        res.write(`event: snapshot\ndata: ${JSON.stringify(bus.snapshot())}\n\n`);
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/demo/burst") {
        if (!demoBurst) {
          sendJson(res, 409, { error: "demo burst is unavailable" });
          return;
        }
        sendJson(res, 202, demoBurst());
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/ingest") {
        const body = parseJson(await readBody(req));
        const event = bus.publish(body);
        sendJson(res, 202, { event, state: bus.snapshot() });
        return;
      }

      const nudge = url.pathname.match(/^\/api\/agents\/([^/]+)\/nudge$/);
      if (req.method === "POST" && nudge) {
        const agentId = decodeURIComponent(nudge[1]!);
        const body = parseJson(await readBody(req)) as { text?: string; channel?: string };
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!text) {
          sendJson(res, 400, { error: "text is required" });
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
        sendJson(res, 200, { agent, state: bus.snapshot() });
        return;
      }

      const approval = url.pathname.match(/^\/api\/approvals\/([^/]+)$/);
      if (req.method === "POST" && approval) {
        const approvalId = decodeURIComponent(approval[1]!);
        const body = parseJson(await readBody(req)) as { decision?: ApprovalDecision };
        if (body.decision !== "approve" && body.decision !== "deny") {
          sendJson(res, 400, { error: "decision must be approve or deny" });
          return;
        }
        bus.publish({
          type: "approval.resolved",
          source: "studio-bus",
          payload: { approvalId, decision: body.decision, actor: "operator" },
        });
        sendJson(res, 200, { state: bus.snapshot() });
        return;
      }

      const control = url.pathname.match(/^\/api\/computer\/([^/]+)\/control$/);
      if (req.method === "POST" && control) {
        const stationId = decodeURIComponent(control[1]!) as StationId;
        if (!(STATION_IDS as readonly string[]).includes(stationId)) {
          sendJson(res, 404, { error: "unknown station" });
          return;
        }
        const body = parseJson(await readBody(req)) as { action?: ComputerControlAction };
        const action = body.action;
        if (action !== "pause" && action !== "takeover" && action !== "handback" && action !== "resume") {
          sendJson(res, 400, { error: "unknown action" });
          return;
        }
        bus.publish({
          type: "computer.control",
          source: "studio-bus",
          payload: { stationId, action, actor: "operator" },
        });
        sendJson(res, 200, { state: bus.snapshot() });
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
          sendJson(res, result.status, result.body);
          return;
        }
        if (result.events) {
          for (const event of result.events) bus.publish(event);
        }
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(result.body));
        return;
      }

      sendJson(res, 404, { error: "not found" });
    } catch (error) {
      if (error instanceof NormalizeError) {
        sendJson(res, 400, { error: error.message });
        return;
      }
      if (error instanceof TransitionError) {
        sendJson(res, error.status, { error: error.message });
        return;
      }
      if (error instanceof SyntaxError) {
        sendJson(res, 400, { error: "invalid JSON" });
        return;
      }
      console.error(error);
      sendJson(res, 500, { error: "internal error" });
    }
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`studio-bus listening on http://127.0.0.1:${port} (${bus.store.mode})`);
  });

  return server;
}
