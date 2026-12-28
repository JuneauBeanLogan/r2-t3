import { describe, expect, it } from "vitest";
import { NormalizeError, normalizeEvent } from "../src/normalize.ts";

describe("normalizeEvent", () => {
  it("fills id and timestamp and accepts a nested payload", () => {
    const event = normalizeEvent({
      type: "agent.message",
      source: "dot",
      payload: { agentId: "dot", from: "Dot", text: "Looks shippable." },
    });
    expect(event.type).toBe("agent.message");
    expect(event.id).toMatch(/^evt_/);
    expect(event.at).toBeTruthy();
    expect(event.payload).toEqual({ agentId: "dot", from: "Dot", text: "Looks shippable." });
  });

  it("normalizes a flat agent.state payload", () => {
    const event = normalizeEvent({
      type: "agent.state",
      agentId: "grok-bot",
      kind: "grok-bot",
      stationId: "computer-rig",
      status: "working",
    });
    expect(event.payload).toMatchObject({
      agentId: "grok-bot",
      stationId: "computer-rig",
      status: "working",
    });
  });

  it("accepts Astra as a studio chalkboard agent", () => {
    const event = normalizeEvent({
      type: "agent.state",
      agentId: "astra",
      kind: "astra",
      modelFamily: "studio",
      stationId: "build-bay",
      status: "working",
    });
    expect(event.payload).toMatchObject({ kind: "astra", modelFamily: "studio" });
  });

  it("accepts Duet as an Anthropic-family agent", () => {
    const event = normalizeEvent({
      type: "agent.state",
      agentId: "duet",
      kind: "duet",
      modelFamily: "anthropic",
      stationId: "review-desk",
      status: "working",
    });
    expect(event.payload).toMatchObject({ kind: "duet", modelFamily: "anthropic" });
  });

  it("rejects unknown types and stations", () => {
    expect(() => normalizeEvent({ type: "nope" })).toThrow(NormalizeError);
    expect(() =>
      normalizeEvent({
        type: "agent.state",
        payload: { agentId: "x", kind: "dot", stationId: "moon", status: "idle" },
      }),
    ).toThrow(/station/);
  });
});
