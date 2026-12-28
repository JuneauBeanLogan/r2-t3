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
  if (url === "https://generativelanguage.googleapis.com/v1beta/interactions") return untilCancelled(signal);
  throw new Error("Unexpected request in director test");
};

function untilCancelled(signal) {
  return new Promise((_, reject) => {
    signal.throwIfAborted();
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}
