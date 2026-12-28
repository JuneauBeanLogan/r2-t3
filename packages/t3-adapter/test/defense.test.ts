import { describe, expect, it } from "vitest";
import { correlationId, mapMilestone, resolutionFor } from "../src/map.ts";

describe("approval resolution mapping", () => {
  it("never maps expiry, cancellation, or neutral resolution to approval", () => {
    for (const resolution of ["expired", "cancelled", "canceled", "neutral", "timeout"]) {
      const events = mapMilestone({
        id: `thread.input_resolved:${resolution}`,
        type: "thread.input_resolved",
        occurredAt: "2026-12-28T00:00:00.000Z",
        threadId: "thread:forge",
        requestId: "req9",
        runId: "run9",
        kind: "approval",
        resolution,
      });
      const resolved = events.find((event) => event.type === "approval.resolved");
      expect(resolved?.payload).toMatchObject({
        decision: "deny",
        resolution: resolution === "canceled" ? "cancelled" : resolution === "timeout" ? "expired" : resolution === "neutral" ? "neutral" : resolution,
      });
      expect(resolutionFor({
        id: "x",
        type: "thread.input_resolved",
        occurredAt: "2026-12-28T00:00:00.000Z",
        resolution,
      })).not.toBe("approved");
    }
  });

  it("keeps a stable request and step correlation id", () => {
    const milestone = {
      id: "thread.needs_input:req1",
      type: "thread.needs_input",
      occurredAt: "2026-12-28T00:00:00.000Z",
      threadId: "thread:forge",
      requestId: "req1",
      runId: "run1",
      kind: "approval",
    };
    expect(correlationId(milestone, "env-a")).toBe("env-a:req1:run1");
    const requested = mapMilestone(milestone, milestone.occurredAt, { environmentId: "env-a" });
    const resolved = mapMilestone(
      { ...milestone, id: "thread.input_resolved:req1", type: "thread.input_resolved", resolution: "approved" },
      milestone.occurredAt,
      { environmentId: "env-a" },
    );
    const a = requested.find((event) => event.type === "approval.requested");
    const b = resolved.find((event) => event.type === "approval.resolved");
    expect(a?.type === "approval.requested" && b?.type === "approval.resolved" && a.payload.approvalId === b.payload.approvalId).toBe(true);
  });

  it("scopes colliding raw ids by environment", () => {
    const milestone = {
      id: "thread.run_settled:same",
      type: "thread.run_settled",
      occurredAt: "2026-12-28T00:00:00.000Z",
      threadId: "thread:same",
      outcome: "completed",
    };
    const a = mapMilestone(milestone, milestone.occurredAt, { environmentId: "env-a" });
    const b = mapMilestone(milestone, milestone.occurredAt, { environmentId: "env-b" });
    expect(a[1]?.type === "agent.state" && a[1].payload.agentId).toBe("env-a:t3:thread:same");
    expect(b[1]?.type === "agent.state" && b[1].payload.agentId).toBe("env-b:t3:thread:same");
    expect(a[0]?.id).not.toBe(b[0]?.id);
  });
});
