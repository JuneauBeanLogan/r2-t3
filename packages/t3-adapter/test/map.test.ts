import { describe, expect, it } from "vitest";
import { mapMilestone, mapOccurrence } from "../src/map.ts";
import { handleT3Webhook, signWebhook } from "../src/webhook.ts";

describe("t3-adapter mapping", () => {
  it("maps thread.run_settled onto a milestone and idle thread agent", () => {
    const events = mapMilestone({
      id: "thread.run_settled:run1",
      type: "thread.run_settled",
      occurredAt: "2026-12-28T00:00:00.000Z",
      projectId: "project:a",
      threadId: "thread:forge",
      runId: "run1",
      outcome: "completed",
    });
    expect(events.map((e) => e.type)).toEqual(["thread.milestone", "agent.state"]);
    expect(events[0]?.payload).toMatchObject({
      source: "thread.run_settled",
      threadId: "local:thread:forge",
    });
    expect(events[1]?.payload).toMatchObject({
      agentId: "local:t3:thread:forge",
      status: "idle",
    });
  });

  it("maps approval needs_input onto approval.requested", () => {
    const events = mapMilestone({
      id: "thread.needs_input:req1",
      type: "thread.needs_input",
      occurredAt: "2026-12-28T00:00:00.000Z",
      threadId: "thread:forge",
      requestId: "req1",
      kind: "approval",
    });
    expect(events.some((e) => e.type === "approval.requested")).toBe(true);
    const approval = events.find((e) => e.type === "approval.requested");
    expect(approval?.payload).toMatchObject({ approvalId: "local:req1:thread:forge", agentId: "local:t3:thread:forge" });
  });

  it("maps an MCP occurrence envelope", () => {
    const events = mapOccurrence({
      eventId: "evt_abc",
      name: "workflow.run_ended",
      timestamp: "2026-12-28T00:01:00.000Z",
      data: {
        id: "workflow.run_ended:wf1",
        type: "workflow.run_ended",
        occurredAt: "2026-12-28T00:01:00.000Z",
        workflowRunId: "wf1",
        outcome: "completed",
      },
    });
    expect(events[0]?.type).toBe("thread.milestone");
    expect(events[0]?.payload).toMatchObject({ workflowRunId: "local:wf1" });
  });
});

describe("webhook receiver", () => {
  it("fails closed when the webhook secret is missing", () => {
    const result = handleT3Webhook({
      rawBody: JSON.stringify({ type: "verification", challenge: "nonce-1" }),
      headers: {},
      config: {},
    });
    expect(result.status).toBe(401);
  });

  it("echoes a signed verification challenge", () => {
    const secret = "whsec_" + Buffer.alloc(24, 7).toString("base64");
    const rawBody = JSON.stringify({ type: "verification", challenge: "nonce-1" });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const result = handleT3Webhook({
      rawBody,
      headers: {
        "webhook-id": "evt_challenge",
        "webhook-timestamp": timestamp,
        "webhook-signature": signWebhook(secret, "evt_challenge", timestamp, rawBody),
      },
      config: { secret },
    });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ challenge: "nonce-1" });
  });

  it("rejects a bad signature when a secret is configured", () => {
    const secret = "whsec_" + Buffer.alloc(24, 7).toString("base64");
    const rawBody = JSON.stringify({
      eventId: "evt_1",
      name: "thread.run_settled",
      timestamp: "2026-12-28T00:00:00.000Z",
      data: {
        id: "m1",
        type: "thread.run_settled",
        occurredAt: "2026-12-28T00:00:00.000Z",
        threadId: "thread:forge",
        outcome: "completed",
      },
    });
    const denied = handleT3Webhook({
      rawBody,
      headers: {
        "webhook-id": "evt_1",
        "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
        "webhook-signature": "v1,not-valid",
      },
      config: { secret },
    });
    expect(denied.status).toBe(401);

    const timestamp = String(Math.floor(Date.now() / 1000));
    const accepted = handleT3Webhook({
      rawBody,
      headers: {
        "webhook-id": "evt_1",
        "webhook-timestamp": timestamp,
        "webhook-signature": signWebhook(secret, "evt_1", timestamp, rawBody),
      },
      config: { secret },
    });
    expect(accepted.status).toBe(200);
    expect(accepted.events?.some((e) => e.type === "thread.milestone")).toBe(true);
  });
});
