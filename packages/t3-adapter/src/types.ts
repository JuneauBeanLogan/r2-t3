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
] as const;

export type T3MilestoneType = (typeof T3_MILESTONE_TYPES)[number];

export interface T3Milestone {
  id: string;
  type: T3MilestoneType | string;
  occurredAt: string;
  projectId?: string | null;
  threadId?: string | null;
  parentThreadId?: string | null;
  workflowRunId?: string | null;
  runId?: string | null;
  requestId?: string | null;
  kind?: "user_input" | "approval" | string;
  outcome?: string;
  resolution?: string;
  summary?: string;
  actor?: { type?: string; id?: string; label?: string };
}

export interface McpEventOccurrence {
  eventId: string;
  name: string;
  timestamp: string;
  data: T3Milestone;
  cursor?: string;
}
