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

  it("accepts a known model line only on a matching T3 snapshot", () => {
    const snapshot = {
      type: "agent.state", source: "t3-adapter", snapshot: true,
      agentId: "thread", kind: "t3-thread", threadId: "thread",
      stationId: "code-bench", status: "working", modelFamily: "google", modelLine: "gemini",
    };
    expect(normalizeEvent(snapshot).payload).toMatchObject({ modelFamily: "google", modelLine: "gemini" });
    for (const change of [
      { source: "dot" }, { snapshot: undefined }, { modelFamily: "xai" },
      { modelLine: "private-model" }, { modelLine: "constructor" },
    ]) {
      expect(() => normalizeEvent({ ...snapshot, ...change })).toThrow(NormalizeError);
    }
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

describe("event envelopes", () => {
  const message = { type: "agent.message", agentId: "dot", text: "ready" };

  it.each(["evt\nevent: snapshot", "evt\rdata: {}", "evt\0hidden", " x", "x ", "x".repeat(513), 123])(
    "rejects unsafe or ambiguous SSE identifiers (%#)",
    (id) => expect(() => normalizeEvent({ ...message, id })).toThrow(NormalizeError),
  );

  it.each(["never", "", null, 10, "2026-01-01T00:00:00", "2026-14-01T00:00:00Z", "2026-02-29T00:00:00Z"])(
    "rejects malformed timestamps (%#)",
    (at) => expect(() => normalizeEvent({ ...message, at })).toThrow(NormalizeError),
  );

  it("requires consistent decisions and accepts observations with no binary decision", () => {
    const resolved = { type: "approval.resolved", approvalId: "request" };
    expect(() => normalizeEvent({ ...resolved, decision: "deny", resolution: "approved" })).toThrow(NormalizeError);
    expect(() => normalizeEvent({ ...resolved, decision: "approve", resolution: "cancelled" })).toThrow(NormalizeError);
    expect(() => normalizeEvent({ ...resolved, source: "t3-adapter", resolution: "approved" })).toThrow(NormalizeError);
    expect(() => normalizeEvent({ ...resolved, resolution: "neutral" })).toThrow(NormalizeError);
    const event = normalizeEvent({ ...resolved, source: "t3-adapter", actor: "t3", resolution: "neutral" });
    expect(event.payload).not.toHaveProperty("decision");
  });

  it("rejects invalid load percentages, unknown nodes, and malformed screen lines", () => {
    const event = { type: "fleet.rebalanced", nodeId: "cloud" };
    expect(() => normalizeEvent({ ...event, loads: { cloud: 101 } })).toThrow(NormalizeError);
    expect(() => normalizeEvent({ ...event, loads: { unknown: 1 } })).toThrow(NormalizeError);
    expect(() => normalizeEvent({ type: "computer.frame", lines: [{}] })).toThrow(NormalizeError);
  });
});
