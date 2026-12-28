import type { MilestoneSource } from "@r2-t3/shared";

export const T3_MILESTONE_TYPES = [
  "thread.run_settled",
  "thread.needs_input",
  "thread.input_resolved",
  "thread.guest_request",
  "thread.guest_request_resolved",
  "pr.watch_wake",
  "workflow.run_started",
  "workflow.needs_input",
  "workflow.input_resolved",
  "workflow.run_paused",
  "workflow.run_resumed",
  "workflow.run_ended",
] as const satisfies readonly MilestoneSource[];

export type T3MilestoneType = (typeof T3_MILESTONE_TYPES)[number];

// The subset of T3's public MilestoneEvent used by the adapter. Free-form fields
// (question, summary, actor label, etc.) stay out of the Studio Bus.
export interface T3Milestone {
  id: string;
  type: T3MilestoneType;
  occurredAt: string;
  projectId?: string | null;
  threadId?: string | null;
  parentThreadId?: string | null;
  workflowRunId?: string | null;
  runId?: string | null;
  requestId?: string | null;
  step?: string;
  kind?: "user_input" | "approval";
  outcome?: string;
  resolution?: string;
  summary?: string;
  actor?: { type?: string; id?: string; label?: string };
}

export interface McpEventOccurrence {
  eventId: string;
  name: T3MilestoneType;
  timestamp: string;
  data: T3Milestone;
  cursor?: string | null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

export function isMilestoneType(value: unknown): value is T3MilestoneType {
  return typeof value === "string" && (T3_MILESTONE_TYPES as readonly string[]).includes(value);
}

export function isMilestone(value: unknown): value is T3Milestone {
  if (!isRecord(value) || !hasText(value.id) || !isMilestoneType(value.type) ||
      !isTimestamp(value.occurredAt)) return false;
  if (value.projectId != null && !hasText(value.projectId)) return false;
  if (value.workflowRunId != null && !hasText(value.workflowRunId)) return false;
  if (value.type.startsWith("workflow.")) {
    if (!value.workflowRunId || value.threadId != null) return false;
  } else if (!hasText(value.threadId)) {
    return false;
  }

  switch (value.type) {
    case "thread.run_settled":
      return value.outcome === "completed" || value.outcome === "failed" ||
        value.outcome === "interrupted" || value.outcome === "cancelled";
    case "thread.needs_input":
    case "thread.input_resolved":
      return hasText(value.requestId) && (value.kind === "approval" || value.kind === "user_input") &&
        (value.type === "thread.needs_input" || hasText(value.resolution));
    case "workflow.needs_input":
    case "workflow.input_resolved":
      return hasText(value.step) && (value.type === "workflow.needs_input" || hasText(value.resolution));
    case "workflow.run_ended":
      return value.outcome === "completed" || value.outcome === "stopped" ||
        value.outcome === "skipped" || value.outcome === "cancelled";
    default:
      return true;
  }
}

export function isOccurrence(value: unknown): value is McpEventOccurrence {
  return isRecord(value) && hasText(value.eventId) && isTimestamp(value.timestamp) &&
    isMilestone(value.data) && value.data.type === value.name;
}
