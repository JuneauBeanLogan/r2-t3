import { afterEach, expect, it, vi } from "vitest";
import { direct } from "./client.ts";
import { lines } from "./lines.ts";

const brief = { idea: "A paper boat in spring", aspect: "9:16", style: "paper" } as const;
const signal = new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());

function events(...records: object[]) {
  const payload = records.map((value) => JSON.stringify(value)).join("\r\n");
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of new TextEncoder().encode(payload)) controller.enqueue(new Uint8Array([byte]));
      controller.close();
    },
  });
  const request = vi.fn().mockResolvedValue(new Response(stream, { headers: { "content-type": "application/x-ndjson" } }));
  vi.stubGlobal("fetch", request);
  return request;
}

it("shows the first actual camera note before the completed draft, even across split UTF-8 characters", async () => {
  const camera = vi.fn();
  const note = "Glide past the café on the boat’s starboard side.";
  const prompt = "A paper boat floats down the Seine. " + note;
  const request = events({ camera: note }, { prompt });
  expect(await direct(brief, "qwen", signal, camera)).toBe(prompt);
  expect(camera).toHaveBeenCalledExactlyOnceWith(note);
  expect(request).toHaveBeenCalledWith("/r2-flow/prompt", expect.objectContaining({
    method: "POST", body: JSON.stringify(brief), redirect: "error", credentials: "same-origin",
    headers: expect.objectContaining({ "X-R2-Writer": "qwen", Accept: "application/x-ndjson" }),
  }));
});

it("leaves explicit framing alone with a workspace writer that still proposes a camera line", async () => {
  const camera = vi.fn();
  const idea = "A cat on the right third.  Keep both spaces.";
  const note = "Hold the cat on the left third.";
  events({ camera: note }, { prompt: idea + " " + note + " The cat yawns." });
  expect(await direct({ ...brief, idea }, "qwen", signal, camera)).toBe(idea + " The cat yawns.");
  expect(camera).not.toHaveBeenCalled();
  events({ camera: note }, { prompt: note + " The cat yawns." });
  expect(await direct({ ...brief, idea: note }, "qwen", signal, camera)).toBe(note + " The cat yawns.");
});

it("keeps browser credentials out of the loopback Claude connection", async () => {
  const request = vi.fn().mockResolvedValue(Response.json({ prompt: "A paper boat." }));
  vi.stubGlobal("fetch", request);
  expect(await direct(brief, "haiku", signal, vi.fn())).toBe("A paper boat.");
  expect(request).toHaveBeenCalledWith("/r2-flow/prompt", expect.objectContaining({
    credentials: "omit", redirect: "error",
  }));
});

it("does not turn an interrupted preview into an editable prompt", async () => {
  events({ camera: "A glimpse." });
  await expect(direct(brief, "qwen", signal, vi.fn())).rejects.toThrow("provider");
  events({ camera: "A glimpse." }, { error: "timeout" });
  await expect(direct(brief, "qwen", signal, vi.fn())).rejects.toThrow("timeout");
});

it("bounds streamed provider output even without a complete line", async () => {
  const input = new Response("x".repeat(500)).body!;
  await expect(lines(input, 100).next()).rejects.toThrow("provider");
});
