import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { isAspect, isBrief, PROMPT_LIMIT, type ClaudeWriter, type Director, type FlowBrief } from "../src/flow/brief.ts";
import { writePrompt } from "./claude.ts";
import { renderClip } from "./omni.ts";
import { isOwner, phoneGate, type Phone } from "./phone.ts";
import { FlowError, isRecord } from "./serviceError.ts";

// The Qwen preview has a writer only. It cannot bill either API.
type Settings = {
  writer: "qwen";
  compose: (brief: FlowBrief, signal: AbortSignal, camera: (text: string) => void) => Promise<string>;
  previewHost?: string;
  google?: never;
  phone?: never;
} | {
  writer: ClaudeWriter;
  anthropic?: string;
  google?: string;
  phone?: Phone;
};
const LIMIT = 16 * 1024;
const ROUTE = "/r2-flow/";
const STATUS = { busy: 429, denied: 403, refused: 422, timeout: 504, invalid: 400, provider: 502 };

function reply(res: ServerResponse, status: number, data: object) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(data));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  if (Number(req.headers["content-length"]) > LIMIT) throw new FlowError("invalid");
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > LIMIT) throw new FlowError("invalid");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new FlowError("invalid");
  }
}

/**
 * An independent endpoint with no access to T3 or the Studio Bus.
 * One explicit click authorizes one operation. No retries or stored jobs.
 */
export function directorHandler(port: number, settings: Settings, request: typeof fetch = fetch) {
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  const starts = { prompt: [] as number[], render: [] as number[] };
  let inFlight = false;
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const { host, origin } = req.headers;
    const loopback = req.socket.remoteAddress === "127.0.0.1" && host && hosts.includes(host) && origin === "http://" + host;
    const preview = settings.writer === "qwen" && settings.previewHost && host === settings.previewHost && origin === "https://" + host;
    const allowed = settings.phone ? isOwner(req, settings.phone) && origin === "https://" + host : loopback || preview;
    if (!allowed ||
        (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") ||
        req.headers["x-r2-flow"] !== "1") return reply(res, 403, { error: "denied" });
    if (req.method !== "POST" || req.headers["content-type"]?.split(";")[0] !== "application/json") {
      return reply(res, 400, { error: "invalid" });
    }
    const action = req.url === ROUTE + "prompt" ? "prompt" : req.url === ROUTE + "render" ? "render" : null;
    const enabled = settings.writer === "qwen" || !!settings.anthropic;
    if (!action || !(action === "prompt" ? enabled : settings.google)) {
      return reply(res, 404, { error: "disabled" });
    }
    // Never charge a different model after a settings change in another tab.
    if (action === "prompt" && req.headers["x-r2-writer"] !== settings.writer) {
      return reply(res, 409, { error: "stale" });
    }
    const abort = new AbortController();
    const publishCamera = (camera: string) => {
      if (req.headers.accept !== "application/x-ndjson" || res.headersSent || abort.signal.aborted) return;
      res.writeHead(200, { "content-type": "application/x-ndjson", "x-accel-buffering": "no" });
      res.write(JSON.stringify({ camera }) + "\n");
    };
    const stop = () => abort.abort();
    const timeout = setTimeout(stop, action === "render" ? 180_000 : settings.writer === "qwen" ? 75_000 : 30_000);
    res.once("close", stop);
    let acquired = false;
    try {
      const input = await readBody(req);
      abort.signal.throwIfAborted();
      const now = Date.now();
      starts[action] = starts[action].filter((t) => now - t < 60_000);
      if (inFlight || starts[action].length >= (action === "prompt" ? 10 : 2)) throw new FlowError("busy");
      acquired = inFlight = true;
      if (action === "prompt") {
        if (!isBrief(input)) throw new FlowError("invalid");
        starts.prompt.push(now);
        const prompt = settings.writer === "qwen"
          ? await settings.compose(input, abort.signal, publishCamera)
          : await writePrompt(input, settings.writer, settings.anthropic!, abort.signal, request);
        if (res.headersSent) return void res.end(JSON.stringify({ prompt }) + "\n");
        return reply(res, 200, { prompt });
      }
      if (!isRecord(input) || Object.keys(input).length !== 3 || input.approve !== "paid-google-video" ||
          !isAspect(input.aspect) || typeof input.prompt !== "string" || !input.prompt.trim() ||
          input.prompt.length > PROMPT_LIMIT) throw new FlowError("invalid");
      starts.render.push(now);
      const clip = await renderClip(input.prompt.trim(), input.aspect, settings.google!, abort.signal, request);
      res.writeHead(200, { "content-type": "video/mp4", "content-length": clip.byteLength });
      res.end(clip);
    } catch (error) {
      const code = abort.signal.aborted ? "timeout" : error instanceof FlowError ? error.code : "provider";
      if (res.destroyed) return;
      if (res.headersSent) res.end(JSON.stringify({ error: code }) + "\n");
      else reply(res, STATUS[code], { error: code });
    } finally {
      clearTimeout(timeout);
      res.off("close", stop);
      if (acquired) inFlight = false;
    }
  };
}

export function directorPlugin(port: number, enabled: boolean | Phone): { plugin?: Plugin; capabilities: Director } {
  const capabilities: Director = { writer: null, render: false };
  if (!enabled) return { capabilities };
  const phone = enabled === true ? undefined : enabled;
  const writer = process.env.R2_FLOW_MODEL?.trim() || "haiku";
  if (writer !== "haiku" && writer !== "sonnet") throw new Error("Use haiku or sonnet for R2_FLOW_MODEL.");
  const anthropic = process.env.ANTHROPIC_API_KEY?.trim();
  const google = process.env.R2_FLOW_RENDER === "1" ? process.env.GEMINI_API_KEY?.trim() : undefined;
  if (phone && !google) throw new Error("The phone studio requires R2_FLOW_RENDER=1 and GEMINI_API_KEY.");
  if (process.env.R2_FLOW_RENDER === "1" && !google) throw new Error("R2_FLOW_RENDER requires GEMINI_API_KEY.");
  if (!anthropic && !google) return { capabilities };
  const handle = directorHandler(port, { writer, anthropic, google, phone });
  return {
    capabilities: { writer: anthropic ? writer : null, render: !!google },
    plugin: phone ? {
      name: "r2-phone-director",
      configurePreviewServer(server) {
        server.middlewares.use(phoneGate(phone));
        mountDirector(handle)(server);
      },
    } : { name: "r2-local-director", configureServer: mountDirector(handle) },
  };
}

export function mountDirector(handle: ReturnType<typeof directorHandler>) {
  return ({ middlewares }: Pick<import("vite").ViteDevServer, "middlewares">) => {
    middlewares.use((req, res, next) => {
      if (!req.url?.startsWith(ROUTE)) return next();
      void handle(req, res);
    });
  };
}
