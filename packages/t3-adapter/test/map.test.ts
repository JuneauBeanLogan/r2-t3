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
    expect(events[1]?.payload).not.toHaveProperty("modelFamily");
    expect(events[1]?.payload).not.toHaveProperty("modelLine");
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
    ["gemini-3", "google", "gemini"],
    ["google/Gemini-3-pro", "google", "gemini"],
    ["gateway:google/gemini-4-neon", "google", "gemini"],
    ["google:gemini-3.5-flash-lite", "google", "gemini"],
    ["opencode/gemini-4-argon", "google", "gemini"],
    ["codex:gpt-5.5", "openai", "gpt"],
    ["gpt-5", "openai", "gpt"],
    ["openai/codex-mini", "openai", "codex"],
    ["o3", "openai", undefined],
    ["anthropic/claude-opus", "anthropic", "claude"],
    ["grok-4", "xai", "grok"],
    ["x-ai/grok-4", "xai", "grok"],
  ] as const)("uses the selected model %s independently of the instance", (model, family, line) => {
    const [event] = mapThreadSnapshot({ ...thread, providerInstanceId: "claude-private", model }, "env");
    expect(event?.payload.modelFamily).toBe(family);
    expect(event?.payload.modelLine).toBe(line);
    expect(JSON.stringify(event)).not.toMatch(/private|providerInstanceId/i);
    expect(JSON.stringify(event)).not.toContain(model);
  });

  it.each([undefined, null, 3, "other", "geminix", "constructor", "google/gpt-5", "private/gemini-3"])(
    "avoids inferring a model for %s from a provider instance or unrelated identifier", (model) => {
      const [event] = mapThreadSnapshot({ ...thread, providerInstanceId: "codex", model }, "env");
      expect(event?.payload.modelFamily).toBe("studio");
      expect(event?.payload).not.toHaveProperty("modelLine");
    },
  );

  it("reconciles a same-family change without emitting duplicates for private aliases", () => {
    const selection = (model: string) => mapThreadSnapshot({ ...thread, model }, "env")[0]!;
    const initial = selection("gpt-5-private");
    expect(selection("gpt-5-alias")).toEqual(initial);
    expect(JSON.stringify(initial)).not.toContain("private");
    expect(selection("codex-mini").id).not.toBe(initial.id);
  });
});
