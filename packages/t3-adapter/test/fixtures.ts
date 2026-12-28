import type { McpEventOccurrence } from "../src/types.ts";

// Synthetic values in T3 Code's public SEP-3415 envelope and t3_thread_list
// row shapes. In particular, a thread input has a requestId but no runId.
export const at = "2026-12-28T00:00:00.000Z";
export const thread = {
  threadId: "private-thread-id",
  projectId: "private-project",
  title: "Private project title",
  providerInstanceId: "claudeAgent",
  model: "claude-opus",
  status: "running",
  waitingForInput: false,
  updatedAt: at,
};

export const request: McpEventOccurrence = {
  eventId: "evt_private",
  name: "thread.needs_input",
  timestamp: at,
  data: {
    id: "thread.needs_input:private-request",
    type: "thread.needs_input",
    occurredAt: at,
    projectId: thread.projectId,
    threadId: thread.threadId,
    parentThreadId: null,
    actor: { type: "agent" },
    requestId: "private-request",
    kind: "approval",
  },
};
