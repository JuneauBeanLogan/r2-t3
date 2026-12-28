import { Buffer } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import { renderClip } from "./omni.ts";

// Synthetic file headers only. No real footage or API requests in these tests.
const bytes = Buffer.from("000000106674797069736f6d00000000000000096d6f6f7600000000096d64617401", "hex");
const video = { type: "video", mime_type: "video/mp4", data: bytes.toString("base64") };
const output = (part: unknown) => ({ type: "model_output", content: [part] });
const done = { status: "completed", steps: [output(video)] };
const brief = 'A tiny robot unfolds a note reading "hello".';
const run = (request: typeof fetch, signal = new AbortController().signal) =>
  renderClip(brief, "9:16", "test-secret", signal, request);

describe("Google Omni renderer", () => {
  it("makes one stateless inline generation and only reads the first model video", async () => {
    const signal = new AbortController().signal;
    const request = vi.fn<typeof fetch>(async () => Response.json({
      ...done,
      steps: [
        { type: "user_input", content: [{ ...video, data: "wrong" }] },
        { type: "thought" }, output({ type: "text" }), output(video), output({ ...video, data: "wrong" }),
      ],
    }));
    expect(await run(request, signal)).toEqual(bytes);
    expect(request).toHaveBeenCalledExactlyOnceWith("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST", redirect: "error", signal,
      headers: { "x-goog-api-key": "test-secret", "content-type": "application/json" },
      body: expect.any(String),
    });
    const body = JSON.parse(String(request.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({
      model: "gemini-omni-1.2-flash", input: expect.stringContaining(JSON.stringify(brief)),
      store: false, stream: false, background: false,
      response_format: { type: "video", delivery: "inline", aspect_ratio: "9:16", duration: "6s", resolution: "720p" },
    });
    expect(body.input).toContain("No music");
    expect(body.input).not.toContain("test-secret");
  });

  it.each([
    null, { ...done, status: "incomplete" }, { ...done, model: "other" },
    { status: "completed", steps: [{ type: "user_input", content: [video] }] },
    ...[
      { type: "video", mime_type: "video/mp4", uri: "https://example.org/video" },
      { ...video, mime_type: "video/webm" }, { ...video, data: video.data + "!" },
      { ...video, data: Buffer.alloc(24).toString("base64") },
      { ...video, data: bytes.subarray(0, -1).toString("base64") },
      { ...video, data: bytes.subarray(0, 25).toString("base64") },
    ].map(part => ({ ...done, steps: [output(part)] })),
  ])("rejects malformed or incomplete result %# without retry or download", async result => {
    const request = vi.fn<typeof fetch>(async () => Response.json(result));
    await expect(run(request)).rejects.toMatchObject({ code: "provider" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("limits response size and keeps provider failures private", async () => {
    await expect(run(async () => Response.json(done, { headers: { "content-length": "20971521" } })))
      .rejects.toMatchObject({ code: "provider" });
    await expect(run(async () => new Response("test-secret", { status: 429 })))
      .rejects.toMatchObject({ code: "busy", message: "busy" });
    await expect(run(async () => { throw new Error(brief); }))
      .rejects.toMatchObject({ code: "provider", message: "provider" });
  });

  it("does not spend on empty, unconfigured or already cancelled requests", async () => {
    const request = vi.fn<typeof fetch>();
    const signal = new AbortController().signal;
    await expect(renderClip(" ", "16:9", "secret", signal, request)).rejects.toMatchObject({ code: "invalid" });
    await expect(renderClip(brief, "16:9", " ", signal, request)).rejects.toMatchObject({ code: "denied" });
    await expect(run(request, AbortSignal.abort())).rejects.toMatchObject({ code: "timeout" });
    expect(request).not.toHaveBeenCalled();
  });

  it("drops a late response when cancelled", async () => {
    const controller = new AbortController();
    await expect(run(async () => {
      controller.abort();
      return Response.json(done);
    }, controller.signal)).rejects.toMatchObject({ code: "timeout" });
  });
});
