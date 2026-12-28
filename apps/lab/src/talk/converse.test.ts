import { describe, expect, it } from "vitest";
import { converse, type Context } from "./converse.ts";
import { ordersFor, sketch } from "./whiteboard.ts";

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

  it.each(["Dot, pause", "Dot pause", "Pause all", "Pause all bots", "Pause all please"])("handles %s as a pause, never a task", (message) => {
    expect(ordersFor(sketch(message)!)).toEqual([]);
    expect(converse(message, simulator).steps).toEqual([{ do: "pause", bot: "dot", paused: true }]);
  });

  it("recognizes a spoken resume and keeps an explicit denial distinct from cancellation", () => {
    const paused: Context = { ...simulator, bots: simulator.bots.map((bot) => ({ ...bot, mood: "paused" })) };
    expect(converse("Dot resume", paused).steps).toEqual([{ do: "pause", bot: "dot", paused: false }]);
    expect(converse("Don’t approve it", paused).steps).toEqual([{ do: "resolve", approvalId: "r1", decision: "deny" }]);
  });
});

describe("simulator questions", () => {
  it.each(["What’s everyone working on?", "What are you working on?", "Any updates?", "Update me", "Give me a status report", "Show all tasks"])(
    "%s asks for the roster without assigning work",
    (message) => {
      expect(ordersFor(sketch(message)!)).toEqual([]);
      expect(converse(message, simulator)).toMatchObject({ roster: true, steps: [], text: expect.stringContaining("Dot") });
    },
  );

  it.each(["Give me an update on Dot", "Update me on Dot", "Dot, status", "Dot, update"])("%s keeps a paused bot paused", (message) => {
    const paused: Context = { ...simulator, bots: simulator.bots.map((bot) => ({ ...bot, mood: "paused" })) };
    expect(ordersFor(sketch(message)!)).toEqual([]);
    expect(converse(message, paused)).toMatchObject({ steps: [], text: "Dot is paused.", topic: "dot" });
  });

  it("keeps the unavailable explanation when no bots have checked in", () => {
    const away: Context = { ...simulator, bots: simulator.bots.map((bot) => ({ ...bot, mood: "away" })) };
    expect(converse("Status", away).roster).toBeFalsy();
  });

  it.each(["What can you do?", "What does this do?"])("offers usable simulator examples for %s", (message) => {
    expect(converse(message, simulator)).toMatchObject({ steps: [], text: expect.stringContaining("Dot, plan the next release") });
  });

  it.each(["How do I connect to T3 Code?", "Connect to T3 Code"])("answers %s without pretending to connect", (message) => {
    expect(ordersFor(sketch(message)!)).toEqual([]);
    expect(converse(message, simulator)).toMatchObject({ steps: [], text: expect.stringContaining("pnpm dev:t3") });
  });

  it.each(["Don’t ship this yet", "Dot, don’t deploy anything", "Hey Dot, do not ship this"])(
    "does not send or suggest a task for %s",
    (message) => {
      expect(ordersFor(sketch(message)!)).toEqual([]);
      expect(converse(message, simulator)).toMatchObject({ steps: [], text: expect.stringContaining("didn’t send") });
    },
  );
});
