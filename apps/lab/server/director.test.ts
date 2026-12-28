import { once } from "node:events";
import { createServer, request, type IncomingHttpHeaders } from "node:http";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { IDEA_LIMIT, PROMPT_LIMIT } from "../src/flow/brief.ts";
import { directorHandler, directorPlugin } from "./director.ts";

const settings = { writer: "haiku", anthropic: "fake-writer", google: "fake-renderer" } as const;
const brief = { idea: "a little paper boat", aspect: "9:16", style: "paper" };
const render = { prompt: "A boat slips into a puddle.", aspect: "9:16", approve: "paid-google-video" };
const answer = () => Response.json({
  stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ prompt: render.prompt }) }],
});

// Bind an actual IPv4 loopback socket. Only provider traffic is mocked.
async function serve(provider: typeof fetch, config: Parameters<typeof directorHandler>[1] = settings) {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP");
  const { port } = address;
  server.on("request", directorHandler(port, config, provider));
  return (action: string, body: unknown, headers: Record<string, string> = {}, signal?: AbortSignal, method = "POST") =>
    new Promise<{ status?: number; headers: IncomingHttpHeaders; data: Buffer }>((resolve, reject) => {
      const req = request({
        host: "127.0.0.1", port, path: `/r2-flow/${action}`, method, signal,
        headers: {
          origin: `http://127.0.0.1:${port}`, "x-r2-flow": "1", "sec-fetch-site": "same-origin",
          "content-type": "application/json; charset=utf-8", "x-r2-writer": "haiku", ...headers,
        },
      }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, data: Buffer.concat(chunks) }));
      });
      req.on("error", reject);
      req.end(typeof body === "string" ? body : JSON.stringify(body));
    });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Flow director capabilities", () => {
  it("keeps disabled contexts inert and only advertises explicitly configured services", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", settings.anthropic);
    vi.stubEnv("GEMINI_API_KEY", settings.google);
    vi.stubEnv("R2_FLOW_RENDER", undefined);
    vi.stubEnv("R2_FLOW_MODEL", undefined);
    const disabled = { capabilities: { writer: null, render: false } };
    expect(directorPlugin(5173, false)).toEqual(disabled);
    expect(directorPlugin(5173, true).capabilities).toEqual({ writer: "haiku", render: false });
    vi.stubEnv("R2_FLOW_MODEL", "sonnet");
    vi.stubEnv("R2_FLOW_RENDER", "1");
    expect(directorPlugin(5173, true).capabilities).toEqual({ writer: "sonnet", render: true });
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    expect(directorPlugin(5173, true).capabilities).toEqual({ writer: null, render: true });
    vi.stubEnv("GEMINI_API_KEY", undefined);
    expect(() => directorPlugin(5173, true)).toThrow(/GEMINI_API_KEY/);
    vi.stubEnv("R2_FLOW_RENDER", undefined);
    expect(directorPlugin(5173, true)).toEqual(disabled);
    vi.stubEnv("R2_FLOW_MODEL", "other");
    expect(() => directorPlugin(5173, true)).toThrow(/R2_FLOW_MODEL/);
  });
});

describe("Flow director over loopback HTTP", () => {
  it("streams one complete camera direction and ends with a draft or a safe failure", async () => {
    const provider = vi.fn<typeof fetch>();
    let fail = false;
    const post = await serve(provider, {
      writer: "qwen",
      compose: async (_brief, _signal, publish) => {
        publish("At water level.");
        publish("Duplicate.");
        if (fail) throw new Error("private model failure");
        return "A boat. At water level.";
      },
    });
    const headers = { "x-r2-writer": "qwen", accept: "application/x-ndjson" };
    const draft = await post("prompt", brief, headers);
    expect(draft.headers["cache-control"]).toBe("no-store");
    expect(draft.headers["content-type"]).toBe("application/x-ndjson");
    expect(draft.data.toString()).toBe('{"camera":"At water level."}\n{"prompt":"A boat. At water level."}\n');
    const plain = await post("prompt", brief, { "x-r2-writer": "qwen" });
    expect(JSON.parse(plain.data.toString())).toEqual({ prompt: "A boat. At water level." });
    fail = true;
    const failed = await post("prompt", brief, headers);
    expect(failed.data.toString()).toBe('{"camera":"At water level."}\n{"error":"provider"}\n');
    expect(provider).not.toHaveBeenCalled();
  });

  it("can expose only the workspace writer at an exact private preview origin", async () => {
    const request = vi.fn<typeof fetch>();
    const compose = vi.fn().mockResolvedValue("A workspace draft.");
    const post = await serve(request, { writer: "qwen", previewHost: "private.test", compose });
    const headers = { host: "private.test", origin: "https://private.test", "x-r2-writer": "qwen" };
    expect((await post("prompt", brief, headers)).status).toBe(200);
    expect((await post("prompt", brief, { ...headers, origin: "http://private.test" })).status).toBe(403);
    expect((await post("prompt", brief, { ...headers, origin: "https://another.test" })).status).toBe(403);
    expect((await post("prompt", brief, { ...headers, "x-r2-writer": "sonnet" })).status).toBe(409);
    expect((await post("render", render, headers)).status).toBe(404);
    const paid = await serve(request);
    expect((await paid("prompt", brief, { ...headers, "x-r2-writer": "haiku" })).status).toBe(403);
    expect(compose).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects cross-site, forged-host and unmarked requests before calling either provider", async () => {
    const provider = vi.fn<typeof fetch>();
    const post = await serve(provider);
    const untrusted: Record<string, string>[] = [
      { origin: "https://outside.test" }, { origin: "null" },
      { host: "outside.test", origin: "http://outside.test" },
      { "sec-fetch-site": "cross-site" }, { "x-r2-flow": "" },
    ];
    for (const headers of untrusted) {
      const result = await post("prompt", brief, headers);
      expect(result.status).toBe(403);
      expect(result.headers["access-control-allow-origin"]).toBeUndefined();
    }
    expect((await post("prompt", undefined, {}, undefined, "GET")).status).toBe(400);
    expect((await post("prompt", brief, { "content-type": "text/plain" })).status).toBe(400);
    expect(provider).not.toHaveBeenCalled();
  });

  it("makes only exact configured routes available", async () => {
    const provider = vi.fn<typeof fetch>();
    const post = await serve(provider, { writer: "haiku", anthropic: settings.anthropic });
    expect((await post("prompt?debug=1", brief)).status).toBe(404);
    expect((await post("render", render)).status).toBe(404);
    expect((await post("prompt", brief, { "x-r2-writer": "sonnet" })).status).toBe(409);
    expect((await post("prompt", brief, { "x-r2-writer": "" })).status).toBe(409);
    expect(provider).not.toHaveBeenCalled();
  });

  it("rejects bad JSON, oversize bodies, invalid briefs and attempts to pass extra context", async () => {
    const provider = vi.fn<typeof fetch>();
    const post = await serve(provider);
    for (const input of [
      "{", null, " ".repeat(16 * 1024) + JSON.stringify(brief),
      { ...brief, idea: " " }, { ...brief, idea: "a".repeat(IDEA_LIMIT + 1) },
      { ...brief, style: "constructor" }, { ...brief, aspect: "1:1" }, { ...brief, threadId: "private" },
    ]) expect((await post("prompt", input)).status).toBe(400);
    expect(provider).not.toHaveBeenCalled();
  });

  it("returns only the draft and requires separate explicit consent for a paid render", async () => {
    const provider = vi.fn<typeof fetch>(async () => answer());
    const post = await serve(provider);
    const draft = await post("prompt", brief);
    expect(draft.status).toBe(200);
    expect(draft.headers["cache-control"]).toBe("no-store");
    expect(draft.headers["x-content-type-options"]).toBe("nosniff");
    expect(JSON.parse(draft.data.toString())).toEqual({ prompt: render.prompt });
    for (const input of [
      { ...render, approve: undefined }, { ...render, approve: true }, { ...render, approve: "yes" },
      { ...render, aspect: "1:1" }, { ...render, prompt: "" }, { ...render, prompt: "a".repeat(PROMPT_LIMIT + 1) },
      { ...render, model: "other" },
    ]) expect((await post("render", input)).status).toBe(400);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(provider.mock.calls[0]?.[0]).toBe("https://api.anthropic.com/v1/messages");

    // Minimal synthetic MP4 boxes. No real footage.
    const clip = Buffer.from("000000106674797069736f6d00000000000000096d6f6f7600000000096d64617401", "hex");
    provider.mockResolvedValueOnce(Response.json({ status: "completed", steps: [{
      type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: clip.toString("base64") }],
    }] }));
    const video = await post("render", render);
    expect(video.status).toBe(200);
    expect(video.headers["cache-control"]).toBe("no-store");
    expect(video.headers["content-type"]).toBe("video/mp4");
    expect(video.data).toEqual(clip);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(provider.mock.calls[1]?.[0]).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
  });

  it("redacts provider failures and applies a separate rolling budget to paid attempts", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    const provider = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ settings, brief }), { status: 500 }));
    const post = await serve(provider);
    for (const status of [502, 502, 429]) {
      const result = await post("render", render);
      expect(result.status).toBe(status);
      expect(JSON.parse(result.data.toString())).toEqual({ error: status === 502 ? "provider" : "busy" });
    }
    expect(provider).toHaveBeenCalledTimes(2);
    provider.mockResolvedValueOnce(answer());
    expect((await post("prompt", brief)).status).toBe(200);
    clock.mockReturnValue(61_001);
    expect((await post("render", render)).status).toBe(502);
    expect(provider).toHaveBeenCalledTimes(4);
  });

  it("blocks overlapping work, cancels on disconnect and frees the slot", async () => {
    const provider = vi.fn<typeof fetch>(async () => answer()).mockImplementationOnce(async (_, init) => {
      await once(init!.signal!, "abort");
      throw new Error("aborted");
    });
    const post = await serve(provider);
    const client = new AbortController();
    const pending = post("prompt", brief, {}, client.signal);
    await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
    expect((await post("render", render)).status).toBe(429);
    expect((await post("prompt", brief)).status).toBe(429);
    const cancelled = once(provider.mock.calls[0]![1]!.signal!, "abort");
    client.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await cancelled;
    expect((await post("prompt", brief)).status).toBe(200);
    expect(provider).toHaveBeenCalledTimes(2);
  });
});
