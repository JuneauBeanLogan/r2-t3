import { describe, expect, it, vi } from "vitest";
import { PROMPT_LIMIT, type FlowBrief } from "../src/flow/brief.ts";
import { writePrompt } from "./claude.ts";
import { FlowError } from "./serviceError.ts";

const brief: FlowBrief = { idea: 'Un renard sans chapeau. Pancarte "Salut !"', aspect: "9:16", style: "paper" };
const prompt = 'Un renard de papier sans chapeau retourne une pancarte "Salut !"';
const answer = { type: "text", text: JSON.stringify({ prompt: `  ${prompt}  ` }) };
const signal = new AbortController().signal;

function draft(request: typeof fetch) {
  return writePrompt(brief, "haiku", "test-only", signal, request);
}

describe("Claude Flow director", () => {
  it.each([
    ["haiku", "claude-haiku-5-5"],
    ["sonnet", "claude-sonnet-5-6"],
  ] as const)("makes one isolated, tools-free %s turn and returns only the shot", async (writer, model) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "private" }, answer],
    }));
    await expect(writePrompt(brief, writer, "test-only", signal, request)).resolves.toBe(prompt);
    expect(request).toHaveBeenCalledTimes(1);
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init).toMatchObject({
      method: "POST", redirect: "error", signal,
      headers: { authorization: "Bearer test-only", "anthropic-version": "2026-10-21" },
    });
    const body = JSON.parse(String(init?.body));
    expect(body).toEqual({
      model, max_tokens: 1536, system: expect.stringContaining("six-second"),
      messages: [{ role: "user", content: JSON.stringify(brief) }],
      output_config: { effort: "low", format: {
        type: "json_schema", schema: {
          type: "object", required: ["prompt"], additionalProperties: false, properties: { prompt: { type: "string" } },
        },
      } },
    });
    expect(body.system).not.toContain(brief.idea);
    expect(String(init?.body)).not.toContain("test-only");
  });

  it.each([
    ["refusal", [answer], "refused"],
    ["max_tokens", [answer], "provider"],
    ["end_turn", [{ type: "text", text: '{"prompt":""}' }], "refused"],
    ["end_turn", [{ type: "text", text: '{"prompt":"a","extra":"b"}' }], "provider"],
    ["end_turn", [{ type: "text", text: "private text" }], "provider"],
    ["end_turn", [{ type: "text", text: JSON.stringify({ prompt: "x".repeat(PROMPT_LIMIT + 1) }) }], "provider"],
    ["end_turn", [{ type: "tool_use" }, answer], "provider"],
    ["end_turn", [answer, answer], "provider"],
  ])("rejects unsafe or incomplete responses (%s, case %#)", async (stop_reason, content, code) => {
    await expect(draft(async () => Response.json({ stop_reason, content }))).rejects.toMatchObject({ code, message: code });
  });

  it.each([[401, "denied"], [429, "busy"], [500, "provider"]] as const)(
    "does not forward or retry HTTP %i errors", async (status, code) => {
      const request = vi.fn<typeof fetch>().mockResolvedValue(new Response("private text", { status }));
      await expect(draft(request)).rejects.toMatchObject({ code, message: code });
      expect(request).toHaveBeenCalledTimes(1);
    },
  );

  it("bounds the outer message and sanitizes network errors", async () => {
    await expect(draft(async () => Response.json({
      stop_reason: "end_turn", content: [answer], padding: "x".repeat(64 * 1024),
    }))).rejects.toEqual(new FlowError("provider"));
    await expect(draft(async () => { throw new Error("private text"); })).rejects.toEqual(new FlowError("provider"));
  });

  it("never dispatches invalid, unconfigured or cancelled briefs", async () => {
    const request = vi.fn<typeof fetch>();
    await expect(writePrompt({ ...brief, idea: " " }, "haiku", "test-only", signal, request))
      .rejects.toEqual(new FlowError("invalid"));
    await expect(writePrompt(brief, "haiku", "", signal, request))
      .rejects.toEqual(new FlowError("denied"));
    await expect(writePrompt(brief, "haiku", "test-only", AbortSignal.abort(), request))
      .rejects.toEqual(new FlowError("timeout"));
    expect(request).not.toHaveBeenCalled();
  });

  it("discards an answer that arrives after cancellation", async () => {
    const controller = new AbortController();
    await expect(writePrompt(brief, "haiku", "test-only", controller.signal, async () => {
      controller.abort();
      return Response.json({ stop_reason: "end_turn", content: [answer] });
    })).rejects.toEqual(new FlowError("timeout"));
  });
});
