import type { ApprovalResolution, StudioEvent } from "@r2-t3/shared";
import type { McpEventOccurrence, T3Milestone } from "./types.ts";

export interface MapContext {
  environmentId?: string;
}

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
    milestone.outcome ? `outcome=${milestone.outcome}` : null,
    milestone.kind ? `kind=${milestone.kind}` : null,
    milestone.resolution ? `resolution=${milestone.resolution}` : null,
    milestone.summary ?? null,
  ].filter(Boolean);
  return bits.join(" · ");
}

export function scopedId(environmentId: string, raw: string): string {
  return `${environmentId}:${raw}`;
}

function agentIdFor(milestone: T3Milestone, environmentId: string): string {
  if (milestone.threadId) return scopedId(environmentId, `t3:${milestone.threadId}`);
  if (milestone.workflowRunId) return scopedId(environmentId, `t3-workflow:${milestone.workflowRunId}`);
  return scopedId(environmentId, "t3-thread");
}

export function correlationId(milestone: T3Milestone, environmentId: string): string {
  const request = milestone.requestId ?? milestone.id;
  const step = milestone.runId ?? milestone.workflowRunId ?? milestone.threadId ?? "step";
  return scopedId(environmentId, `${request}:${step}`);
}

export function resolutionFor(milestone: T3Milestone): ApprovalResolution {
  const value = (milestone.resolution ?? milestone.outcome ?? "").toLowerCase();
  if (value === "denied" || value === "rejected" || value === "deny") return "denied";
  if (value === "expired" || value === "timeout" || value === "timed_out") return "expired";
  if (value === "cancelled" || value === "canceled" || value === "cancel") return "cancelled";
  if (value === "approved" || value === "approve" || value === "accepted") return "approved";
  return "neutral";
}

export function mapMilestone(
  milestone: T3Milestone,
  at = milestone.occurredAt,
  context: MapContext = {},
): StudioEvent[] {
  const environmentId = context.environmentId ?? "local";
  const events: StudioEvent[] = [];
  const agentId = agentIdFor(milestone, environmentId);
  const stationId =
    milestone.type === "thread.needs_input" || milestone.type === "workflow.needs_input"
      ? "review-desk"
      : milestone.type === "thread.run_settled" || milestone.type === "workflow.run_ended"
        ? "build-bay"
        : "code-bench";

  events.push({
    id: scopedId(environmentId, `ms_${milestone.id}`),
    type: "thread.milestone",
    at,
    source: "t3-adapter",
    payload: {
      source: milestone.type,
      threadId: milestone.threadId ? scopedId(environmentId, milestone.threadId) : null,
      projectId: milestone.projectId ? scopedId(environmentId, milestone.projectId) : null,
      workflowRunId: milestone.workflowRunId ? scopedId(environmentId, milestone.workflowRunId) : null,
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
      id: scopedId(environmentId, `st_${milestone.id}`),
      type: "agent.state",
      at,
      source: "t3-adapter",
      payload: {
        agentId,
        kind: "t3-thread",
        modelFamily: "openai",
        name: "T3 thread",
        role: "T3 thread",
        stationId,
        status: waiting ? "waiting" : settled ? "idle" : "working",
        task: titleFor(milestone),
        speech: titleFor(milestone),
        threadId: milestone.threadId ? scopedId(environmentId, milestone.threadId) : null,
        computerStationId: null,
      },
    });
  }

  const needsApproval =
    (milestone.type === "thread.needs_input" && milestone.kind === "approval") ||
    milestone.type === "workflow.needs_input";
  if (needsApproval) {
    const approvalId = correlationId(milestone, environmentId);
    events.push({
      id: scopedId(environmentId, `ap_${milestone.id}`),
      type: "approval.requested",
      at,
      source: "t3-adapter",
      payload: {
        approvalId,
        agentId,
        stationId: "computer-rig",
        title: titleFor(milestone),
        detail: detailFor(milestone),
        command: "approval",
      },
    });
  }

  const resolvedApproval =
    (milestone.type === "thread.input_resolved" && milestone.kind === "approval") ||
    milestone.type === "workflow.input_resolved";
  if (resolvedApproval) {
    const resolution = resolutionFor(milestone);
    events.push({
      id: scopedId(environmentId, `ar_${milestone.id}`),
      type: "approval.resolved",
      at,
      source: "t3-adapter",
      payload: {
        approvalId: correlationId(milestone, environmentId),
        decision: resolution === "approved" ? "approve" : "deny",
        resolution,
        actor: "t3",
        requestId: milestone.requestId ?? undefined,
        stepId: milestone.runId ?? milestone.workflowRunId ?? undefined,
      },
    });
  }

  return events;
}

export function mapOccurrence(occurrence: McpEventOccurrence, context: MapContext = {}): StudioEvent[] {
  const data = occurrence.data ?? ({} as T3Milestone);
  const milestone: T3Milestone = {
    ...data,
    id: data.id ?? occurrence.eventId,
    type: data.type ?? occurrence.name,
    occurredAt: data.occurredAt ?? occurrence.timestamp,
  };
  return mapMilestone(milestone, occurrence.timestamp, context);
}

export function mapThreadSnapshot(
  thread: Record<string, unknown>,
  environmentId: string,
  at = new Date().toISOString(),
): StudioEvent[] {
  const threadId = typeof thread.threadId === "string" ? thread.threadId : typeof thread.id === "string" ? thread.id : null;
  if (!threadId) return [];
  const statusRaw = typeof thread.status === "string" ? thread.status.toLowerCase() : "";
  const waiting = statusRaw.includes("wait") || statusRaw.includes("input") || statusRaw === "needs_input";
  const working = statusRaw.includes("run") || statusRaw.includes("work") || statusRaw === "working";
  return [
    {
      id: scopedId(environmentId, `snap_${threadId}_${statusRaw || "unknown"}`),
      type: "agent.state",
      at,
      source: "t3-adapter",
      payload: {
        agentId: scopedId(environmentId, `t3:${threadId}`),
        kind: "t3-thread",
        modelFamily: "openai",
        name: "T3 thread",
        role: "T3 thread",
        stationId: waiting ? "review-desk" : working ? "code-bench" : "build-bay",
        status: waiting ? "waiting" : working ? "working" : "idle",
        task: typeof thread.title === "string" ? thread.title : "Thread snapshot",
        speech: typeof thread.title === "string" ? thread.title : "Thread snapshot",
        threadId: scopedId(environmentId, threadId),
        computerStationId: null,
      },
    },
  ];
}

export function mapUnknownMilestone(input: unknown, context: MapContext = {}): StudioEvent[] {
  if (!input || typeof input !== "object") return [];
  const record = input as Record<string, unknown>;
  if (typeof record.eventId === "string" && record.data && typeof record.data === "object") {
    return mapOccurrence(record as unknown as McpEventOccurrence, context);
  }
  if (typeof record.type === "string" && typeof record.id === "string") {
    return mapMilestone(record as unknown as T3Milestone, undefined, context);
  }
  return [];
}
