import { describe, expect, it } from "vitest";
import { converse, type Context } from "./converse.ts";

const simulator: Context = {
  mode: "simulator", link: "live", about: null, topic: null,
  bots: [{ id: "dot", name: "Dot", role: "", zone: "desk", mood: "working", task: "", brief: [], label: "", speech: null }],
  approvals: [{
    id: "r1", bot: "dot", agentId: "dot", stationId: "review-desk", status: "pending",
    title: "Review this", detail: "", command: "", requestedAt: "2026-12-28T00:00:00Z", resolvedAt: null,
  }],
};

describe("simulator controls", () => {
  it.each(["approve", "pause Dot", "tell Dot to test the build"])("only interprets %s as an action in the simulator", (message) => {
    expect(converse(message, simulator).steps).toHaveLength(1);
    expect(converse(message, { ...simulator, mode: "t3-live" }).steps).toEqual([]);
    expect(converse(message, { ...simulator, mode: "t3-degraded" }).steps).toEqual([]);
  });
});
