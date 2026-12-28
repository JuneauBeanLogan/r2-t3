import { readFileSync } from "node:fs";

// Loaded only by the port 4195 test process. Never fall through to a network request.
if (process.env.ANTHROPIC_API_KEY !== "fixture-writer" || process.env.GEMINI_API_KEY !== "fixture-renderer") {
  throw new Error("Expected synthetic provider keys");
}

globalThis.fetch = async (url, { body, signal }) => {
  const data = JSON.parse(body);
  if (url === "https://api.anthropic.com/v1/messages") {
    const { idea } = JSON.parse(data.messages[0].content);
    if (idea === "Refuse this scene") return Response.json({ stop_reason: "refusal" });
    if (idea === "Wait for a comet") return untilCancelled(signal);
    const text = JSON.stringify({ prompt: "A paper cat sails across a fjord. The moon rises." });
    return Response.json({ stop_reason: "end_turn", content: [{ type: "text", text }] });
  }
  if (url === "https://generativelanguage.googleapis.com/v1beta/interactions") {
    if (data.input.includes("A paper cat rows toward a red lighthouse.")) return untilCancelled(signal);
    // A short original H.264 animation of colored squares. Exercise the real
    // inline Google response decoder, player and download without an account.
    const clip = readFileSync(new URL("./fixtures/projector.mp4", import.meta.url), "base64");
    return Response.json({ status: "completed", model: data.model, steps: [{
      type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: clip }],
    }] });
  }
  throw new Error("Unexpected request in director test");
};

function untilCancelled(signal) {
  return new Promise((_, reject) => {
    signal.throwIfAborted();
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}
