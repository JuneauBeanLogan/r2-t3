import { describe, expect, it } from "vitest";
import { mapMilestone, mapOccurrence, mapUnknownMilestone } from "../src/map.ts";
import { at, request, thread } from "./fixtures.ts";

describe("observed approvals", () => {
  it.each([
    ["resolved", "neutral"], ["expired", "expired"], ["cancelled", "cancelled"],
    ["canceled", "cancelled"], ["timeout", "expired"], ["approved", "neutral"],
  ])("never infers a binary decision from %s", (resolution, expected) => {
    const opened = mapOccurrence(request).find((e) => e.type === "approval.requested");
    const closed = mapMilestone({
      ...request.data, id: "another-id", type: "thread.input_resolved", resolution,
    }).find((e) => e.type === "approval.resolved");
    expect(closed?.payload).toEqual({
      actor: "t3", approvalId: opened?.payload.approvalId, resolution: expected,
    });
  });

  it("correlates workflow questions by run and step without exposing question text", () => {
    const input = {
      id: `workflow.needs_input:private-run:private-step:${at}`, type: "workflow.needs_input", occurredAt: at,
      threadId: null, workflowRunId: "private-run", step: "private-step", question: "private text",
    } as const;
    const events = mapMilestone(input);
    const opened = events.find((e) => e.type === "approval.requested");
    const other = mapMilestone({ ...input, step: "another" }).find((e) => e.type === "approval.requested");
    const answered = mapMilestone({
      ...input, id: `workflow.input_resolved:private-run:private-step:${at}`,
      type: "workflow.input_resolved", resolution: "answered",
    });
    expect(answered.find((e) => e.type === "agent.state")?.payload.status).toBe("working");
    const closed = answered.find((e) => e.type === "approval.resolved");
    const reopened = mapMilestone({
      ...input, id: "workflow.needs_input:private-run:private-step:2026-12-28T00:03:00.000Z",
    }).find((e) => e.type === "approval.requested");
    expect(opened?.payload.approvalId).not.toBe(reopened?.payload.approvalId);
    expect(opened?.payload.approvalId).not.toBe(other?.payload.approvalId);
    expect(closed?.payload).toEqual({
      actor: "t3", approvalId: opened?.payload.approvalId, resolution: "neutral",
    });
    expect(JSON.stringify([events, closed])).not.toMatch(/private/i);
  });

  it("uses stable event IDs across poll and webhook while separating environments", () => {
    const a = mapOccurrence(request, { environmentId: "env-a" });
    const again = mapOccurrence({ ...request, eventId: "delivery-id" }, { environmentId: "env-a" });
    const b = mapOccurrence(request, { environmentId: "env-b" });
    expect(a).toEqual(again);
    expect(a[0]?.id).not.toBe(b[0]?.id);
    expect(a[1]?.payload).not.toEqual(b[1]?.payload);
    expect(a[2]?.payload).not.toEqual(b[2]?.payload);
  });

  it("never forwards untrusted summaries or lifecycle data", () => {
    const events = mapMilestone({
      id: "private\nevent: fake", type: "pr.watch_wake", occurredAt: at,
      threadId: thread.threadId, summary: "private", actor: { label: "private" },
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.id).toMatch(/^t3-ms_[0-9a-f]{32}$/);
    expect(JSON.stringify(events)).not.toContain("private");
    for (const invalid of [
      { ...request, name: "thread.input_resolved" },
      { ...request, timestamp: "not a date" },
      { ...request.data, requestId: null },
      { ...request.data, threadId: { arbitrary: "data" } },
      { ...request.data, occurredAt: "today" },
      { ...request.data, type: "unrecognized" },
      { ...request.data, type: "thread.run_settled", outcome: "private" },
    ]) expect(mapUnknownMilestone(invalid)).toEqual([]);
  });
});
