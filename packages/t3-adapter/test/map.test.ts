import { describe, expect, it } from "vitest";
import { mapMilestone, mapOccurrence, mapThreadSnapshot } from "../src/map.ts";
import { at, request, thread } from "./fixtures.ts";

describe("T3 state mapping", () => {
  it("joins snapshots, milestones and attention cards by opaque reference", () => {
    const events = mapOccurrence(request);
    const [snapshot] = mapThreadSnapshot(thread, "local");
    const agentId = snapshot!.payload.agentId;
    expect(agentId).toMatch(/^t3-thread_[a-f0-9]{32}$/);
    expect(snapshot?.payload).toMatchObject({
      name: expect.stringMatching(/^Thread [0-9A-F]{6}$/), modelFamily: "anthropic", status: "working",
    });
    expect(events.map((e) => e.type)).toEqual(["thread.milestone", "agent.state", "approval.requested"]);
    expect(events[0]?.payload).toMatchObject({ source: request.name, threadId: agentId });
    expect(events[1]?.payload).toMatchObject({ agentId, status: "waiting", stationId: "review-desk" });
    expect(events[1]?.payload).not.toHaveProperty("modelFamily", "openai");
    expect(events[2]?.payload).toMatchObject({ agentId, approvalId: expect.stringMatching(/^t3-approval_/) });
    expect(JSON.stringify([events, snapshot])).not.toMatch(/private/i);
  });

  it("keeps questions distinct from approvals", () => {
    const events = mapMilestone({ ...request.data, kind: "user_input" });
    expect(events.map((event) => event.type)).toEqual(["thread.milestone", "agent.state"]);
    expect(events[1]?.payload).toMatchObject({ status: "waiting", task: "Thread needs input" });
  });

  it.each([
    ["thread.run_settled", "completed", "idle"],
    ["thread.run_settled", "failed", "blocked"],
    ["workflow.run_started", undefined, "working"],
    ["workflow.run_paused", undefined, "paused"],
    ["workflow.run_resumed", undefined, "working"],
    ["workflow.run_ended", "completed", "idle"],
  ] as const)("maps %s (%s) to %s", (type, outcome, status) => {
    const workflow = type.startsWith("workflow.");
    const events = mapMilestone({
      type, outcome, id: "transition", occurredAt: at,
      threadId: workflow ? null : thread.threadId, workflowRunId: "wf1",
    });
    expect(events.map((e) => e.type)).toEqual(["thread.milestone", "agent.state"]);
    expect(events[1]?.payload).toMatchObject({
      agentId: expect.stringMatching(workflow ? /^t3-workflow_/ : /^t3-thread_/), status,
    });
  });

  it.each([
    ["queued", false, "working"],
    ["running", true, "waiting"],
    ["waiting", true, "waiting"],
    ["waiting", false, "working"],
    ["failed", false, "blocked"],
    ["rolled_back", false, "idle"],
  ] as const)("maps status %s, waitingForInput %s to %s", (status, waitingForInput, expected) => {
    const [event] = mapThreadSnapshot({ ...thread, status, waitingForInput }, "env");
    expect(event?.payload.status).toBe(expected);
  });

  it("keeps dismissed failures quiet without hiding a pending request", () => {
    const failed = { ...thread, status: "failed" };
    for (const flag of ["settled", "snoozed"]) {
      const row = { ...failed, [flag]: true };
      expect(mapThreadSnapshot(row, "env")[0]?.payload.status).toBe("idle");
      expect(mapThreadSnapshot({ ...row, waitingForInput: true }, "env")[0]?.payload.status).toBe("waiting");
    }
  });

  it("deduplicates unchanged rows while allowing a return to the same status later", () => {
    const [first] = mapThreadSnapshot(thread, "env");
    const [again] = mapThreadSnapshot(thread, "env");
    const [later] = mapThreadSnapshot({ ...thread, updatedAt: "2026-12-28T00:01:00.000Z" }, "env");
    expect(first).toEqual(again);
    expect(later?.id).not.toBe(first?.id);
    expect(later?.payload.agentId).toBe(first?.payload.agentId);
    expect(first?.at).toBe(at);
  });

  it.each([
    ["gemini-3", "google"], ["gpt-5", "openai"], ["grok-4", "xai"], ["other", "studio"],
  ])("maps model %s without exposing provider identifiers", (model, family) => {
    const [event] = mapThreadSnapshot({ ...thread, providerInstanceId: "private", model }, "env");
    expect(event?.payload.modelFamily).toBe(family);
    expect(JSON.stringify(event)).not.toMatch(/private/i);
  });
});
