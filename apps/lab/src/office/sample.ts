import { MODEL_LINE_FAMILY, type Agent, type LabState, type MilestoneSource, type ModelLine } from "@r2-t3/shared";

// A static walkthrough of the read-only monitor. Construct it independently
// of LocalLab so a draft, conversation or task never enters the sample feed.
export function sampleMonitor(now = Date.now()): LabState {
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const thread = (
    id: string, name: string, modelLine: ModelLine,
    status: Agent["status"], task: string, minutes: number,
  ): Agent => ({
    id, kind: "t3-thread", threadId: id, name, modelLine, modelFamily: MODEL_LINE_FAMILY[modelLine], status, task,
    role: "T3 thread", stationId: "code-bench", speech: null,
    computerStationId: null, updatedAt: ago(minutes),
  });
  const event = (id: string, source: MilestoneSource, title: string, minutes: number) => ({
    id: id + "-" + minutes, threadId: id, workflowRunId: null, projectId: null,
    source, title, detail: "", at: ago(minutes),
  });

  return {
    // Keep this out of the real connection state machine.
    mode: "simulator", updatedAt: ago(0), stations: [], computers: [], fleet: [], messages: [],
    agents: [
      thread("release", "Review the release checklist", "codex", "waiting", "Waiting for approval", 1),
      thread("layout", "Fix the iPhone layout", "claude", "working", "Thread running", 3),
      thread("build", "Run the browser tests", "gemini", "blocked", "Thread turn failed", 6),
      thread("keys", "Add keyboard navigation", "gpt", "working", "Thread running", 8),
      thread("docs", "Update the setup guide", "claude", "idle", "Thread completed", 12),
      thread("search", "Search across projects", "grok", "idle", "Thread completed", 21),
    ],
    approvals: [{
      id: "sample-request", agentId: "release", stationId: "review-desk", status: "pending",
      title: "Thread needs approval", detail: "In a connected session you would review this request in T3 Code.",
      command: "redacted", requestedAt: ago(1), resolvedAt: null,
    }],
    milestones: [
      event("release", "thread.needs_input", "Thread needs approval", 1),
      event("layout", "thread.input_resolved", "Thread input resolved", 3),
      event("build", "thread.run_settled", "Thread turn failed", 6),
      event("layout", "thread.needs_input", "Thread needs input", 9),
      event("docs", "thread.run_settled", "Thread turn completed", 12),
      event("release", "thread.run_settled", "Thread turn completed", 16),
      event("search", "thread.run_settled", "Thread turn completed", 21),
      event("build", "thread.run_settled", "Thread turn interrupted", 32),
    ],
  };
}
