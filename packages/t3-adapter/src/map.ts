import type { StudioEvent } from "@r2-t3/shared";
import type { McpEventOccurrence, T3Milestone } from "./types.ts";

function titleFor(milestone: T3Milestone): string {
  switch (milestone.type) {
    case "thread.run_settled":
      return `Thread turn ${milestone.outcome ?? "settled"}`;
    case "thread.needs_input":
      return milestone.kind === "approval" ? "Thread needs approval" : "Thread needs input";
    case "thread.input_resolved":
      return "Thread input resolved";
    case "thread.guest_request":
      return "Guest request";
    case "thread.guest_request_resolved":
      return "Guest request resolved";
    case "pr.watch_wake":
      return "Pull request watch woke a thread";
    case "workflow.run_started":
      return "Workflow run started";
    case "workflow.needs_input":
      return "Workflow needs input";
    case "workflow.input_resolved":
      return "Workflow input resolved";
    case "workflow.run_paused":
      return "Workflow paused";
    case "workflow.run_resumed":
      return "Workflow resumed";
    case "workflow.run_ended":
      return `Workflow ${milestone.outcome ?? "ended"}`;
    default:
      return milestone.type;
  }
}

function detailFor(milestone: T3Milestone): string {
  const bits = [
    milestone.threadId ? `thread=${milestone.threadId}` : null,
    milestone.workflowRunId ? `workflow=${milestone.workflowRunId}` : null,
    milestone.outcome ? `outcome=${milestone.outcome}` : null,
    milestone.kind ? `kind=${milestone.kind}` : null,
    milestone.resolution ? `resolution=${milestone.resolution}` : null,
    milestone.summary ?? null,
  ].filter(Boolean);
  return bits.join(" · ");
}

function agentIdFor(milestone: T3Milestone): string {
  if (milestone.threadId) return `t3:${milestone.threadId}`;
  if (milestone.workflowRunId) return `t3-workflow:${milestone.workflowRunId}`;
  return "t3-thread";
}

export function mapMilestone(milestone: T3Milestone, at = milestone.occurredAt): StudioEvent[] {
  const events: StudioEvent[] = [];
  const agentId = agentIdFor(milestone);
  const stationId =
    milestone.type === "thread.needs_input" || milestone.type === "workflow.needs_input"
      ? "review-desk"
      : milestone.type === "thread.run_settled" || milestone.type === "workflow.run_ended"
        ? "build-bay"
        : "code-bench";

  events.push({
    id: `ms_${milestone.id}`,
    type: "thread.milestone",
    at,
    source: "t3-adapter",
    payload: {
      source: milestone.type,
      threadId: milestone.threadId ?? null,
      projectId: milestone.projectId ?? null,
      workflowRunId: milestone.workflowRunId ?? null,
      title: titleFor(milestone),
      detail: detailFor(milestone),
    },
  });

  if (milestone.threadId || milestone.workflowRunId) {
    const waiting =
      milestone.type === "thread.needs_input" || milestone.type === "workflow.needs_input";
    const settled =
      milestone.type === "thread.run_settled" ||
      milestone.type === "workflow.run_ended" ||
      milestone.type === "thread.input_resolved" ||
      milestone.type === "workflow.input_resolved";
    events.push({
      id: `st_${milestone.id}`,
      type: "agent.state",
      at,
      source: "t3-adapter",
      payload: {
        agentId,
        kind: "t3-thread",
        modelFamily: "openai",
        name: milestone.threadId ? `T3 ${milestone.threadId}` : `Workflow ${milestone.workflowRunId}`,
        role: "T3 thread",
        stationId,
        status: waiting ? "waiting" : settled ? "idle" : "working",
        task: titleFor(milestone),
        speech: titleFor(milestone),
        threadId: milestone.threadId ?? null,
        computerStationId: null,
      },
    });
  }

  const needsApproval =
    (milestone.type === "thread.needs_input" && milestone.kind === "approval") ||
    milestone.type === "workflow.needs_input";
  if (needsApproval) {
    const approvalId = milestone.requestId ?? milestone.id;
    events.push({
      id: `ap_${milestone.id}`,
      type: "approval.requested",
      at,
      source: "t3-adapter",
      payload: {
        approvalId,
        agentId,
        stationId: "computer-rig",
        title: titleFor(milestone),
        detail: detailFor(milestone),
        command: milestone.requestId ?? milestone.type,
      },
    });
  }

  const resolvedApproval =
    (milestone.type === "thread.input_resolved" && milestone.kind === "approval") ||
    milestone.type === "workflow.input_resolved";
  if (resolvedApproval) {
    const approvalId = milestone.requestId ?? milestone.id;
    const denied = milestone.resolution === "denied" || milestone.resolution === "rejected";
    events.push({
      id: `ar_${milestone.id}`,
      type: "approval.resolved",
      at,
      source: "t3-adapter",
      payload: {
        approvalId,
        decision: denied ? "deny" : "approve",
        actor: "t3",
      },
    });
  }

  return events;
}

export function mapOccurrence(occurrence: McpEventOccurrence): StudioEvent[] {
  const data = occurrence.data ?? ({} as T3Milestone);
  const milestone: T3Milestone = {
    ...data,
    id: data.id ?? occurrence.eventId,
    type: data.type ?? occurrence.name,
    occurredAt: data.occurredAt ?? occurrence.timestamp,
  };
  return mapMilestone(milestone, occurrence.timestamp);
}

export function mapUnknownMilestone(input: unknown): StudioEvent[] {
  if (!input || typeof input !== "object") return [];
  const record = input as Record<string, unknown>;
  if (typeof record.eventId === "string" && record.data && typeof record.data === "object") {
    return mapOccurrence(record as unknown as McpEventOccurrence);
  }
  if (typeof record.type === "string" && typeof record.id === "string") {
    return mapMilestone(record as unknown as T3Milestone);
  }
  return [];
}
