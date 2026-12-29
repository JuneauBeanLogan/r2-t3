import { createHash } from "node:crypto";
import {
  MODEL_LINE_FAMILY,
  type AgentStatus,
  type ApprovalResolution,
  type ModelFamily,
  type ModelLine,
  type StudioEvent,
} from "@r2-t3/shared";
import {
  hasText,
  isMilestone,
  isOccurrence,
  isTimestamp,
  type McpEventOccurrence,
  type T3Milestone,
} from "./types.ts";

export interface MapContext {
  environmentId?: string;
}

// Public references are also journal keys and SSE IDs. Frame the input as a tuple
// so neither delimiters in opaque T3 IDs nor distinct environments can collide.
function reference(kind: string, environmentId: string, ...parts: string[]): string {
  const hash = createHash("sha256").update(JSON.stringify([environmentId, ...parts])).digest("hex");
  return `t3-${kind}_${hash.slice(0, 32)}`;
}

function label(id: string): string {
  return `${id.startsWith("t3-workflow_") ? "Workflow" : "Thread"} ${id.slice(-6).toUpperCase()}`;
}

export function correlationId(milestone: T3Milestone, environmentId: string): string {
  const { threadId, requestId, workflowRunId, step } = milestone;
  if (threadId && requestId) return reference("approval", environmentId, "thread", threadId, requestId);
  if (!workflowRunId || !step) throw new Error("Missing T3 input reference");

  // A workflow can reopen a step. T3's paired milestone IDs share the
  // opening timestamp. Fall back to run and step for opaque IDs.
  const prefix = `${milestone.type}:${workflowRunId}:${step}:`;
  const openedAt = milestone.id.startsWith(prefix) ? milestone.id.slice(prefix.length) : "";
  const attempt = isTimestamp(openedAt) ? openedAt : "";
  return reference("approval", environmentId, "workflow", workflowRunId, step, attempt);
}

export function resolutionFor(milestone: T3Milestone): ApprovalResolution {
  switch (milestone.resolution) {
    case "expired":
    case "timeout":
    case "timed_out":
      return "expired";
    case "cancelled":
    case "canceled":
    case "cancel":
      return "cancelled";
    default:
      // T3 says "resolved" or "answered" without revealing a decision.
      return "neutral";
  }
}

interface Presentation {
  title: string;
  detail?: string;
  status?: AgentStatus;
}

function presentation(milestone: T3Milestone): Presentation {
  switch (milestone.type) {
    case "thread.run_settled":
      return {
        title: `Thread turn ${milestone.outcome}`,
        status: milestone.outcome === "failed" ? "blocked" : "idle",
      };
    case "thread.needs_input":
      return {
        title: milestone.kind === "approval" ? "Thread needs approval" : "Thread needs input",
        detail: milestone.kind === "approval" ? "Review the request in T3 Code." : "Answer in T3 Code.",
        status: "waiting",
      };
    case "thread.input_resolved": {
      const resolution = resolutionFor(milestone);
      return { title: `Thread input ${resolution === "neutral" ? "resolved" : resolution}`, status: "idle" };
    }
    case "workflow.input_resolved": {
      // A question ending normally lets the run proceed. T3 sends run_resumed
      // only for a manual unpause, not for an answer or timeout.
      const resolution = resolutionFor(milestone);
      const action = milestone.resolution === "withdrawn" || milestone.resolution === "answered"
        ? milestone.resolution : resolution === "neutral" ? "resolved" : resolution;
      return {
        title: `Workflow question ${action}`,
        status: resolution === "cancelled" ? "idle" : "working",
      };
    }
    // A guest message or PR notification alone says nothing about run state.
    case "thread.guest_request":
      return { title: "Guest request", detail: "Review in T3 Code." };
    case "thread.guest_request_resolved":
      return { title: "Guest request resolved" };
    case "pr.watch_wake":
      return { title: "Watched pull request changed" };
    case "workflow.run_started":
      return { title: "Workflow run started", status: "working" };
    case "workflow.needs_input":
      return { title: "Workflow needs an answer", detail: "Answer in T3 Code.", status: "waiting" };
    case "workflow.run_paused":
      return { title: "Workflow paused", status: "paused" };
    case "workflow.run_resumed":
      return { title: "Workflow resumed", status: "working" };
    case "workflow.run_ended":
      return { title: `Workflow ${milestone.outcome}`, status: "idle" };
  }
}

function stateEvent(
  id: string,
  at: string,
  agentId: string,
  threadId: string | null,
  status: AgentStatus,
  task: string,
): StudioEvent<"agent.state"> {
  const stationId = status === "waiting" ? "review-desk"
    : status === "idle" || status === "blocked" ? "build-bay" : "code-bench";
  return {
    id,
    type: "agent.state",
    at,
    source: "t3-adapter",
    payload: {
      agentId,
      kind: "t3-thread",
      name: label(agentId),
      role: threadId ? "T3 thread" : "T3 workflow",
      stationId,
      status,
      task,
      speech: task,
      threadId,
      computerStationId: null,
    },
  };
}

export function mapMilestone(
  milestone: T3Milestone,
  at = milestone.occurredAt,
  context: MapContext = {},
): StudioEvent[] {
  if (!isMilestone(milestone) || !isTimestamp(at)) return [];
  const environmentId = context.environmentId?.trim() || "local";
  const threadId = milestone.threadId ? reference("thread", environmentId, milestone.threadId) : null;
  const workflowRunId = milestone.workflowRunId
    ? reference("workflow", environmentId, milestone.workflowRunId) : null;
  const agentId = threadId ?? workflowRunId;
  if (!agentId) return [];
  // The same transition can have different MCP eventIds over webhook and poll.
  // T3 guarantees data.id is stable across both delivery modes.
  const eventId = (kind: string) => reference(kind, environmentId, milestone.type, milestone.id);
  const { title, detail = "", status } = presentation(milestone);
  const events: StudioEvent[] = [{
    id: eventId("ms"), type: "thread.milestone", at, source: "t3-adapter",
    payload: {
      ...((milestone.type === "thread.run_settled" || milestone.type === "workflow.run_ended") &&
        (milestone.outcome === "completed" || milestone.outcome === "failed") && { outcome: milestone.outcome }),
      source: milestone.type, threadId, workflowRunId, title, detail,
      projectId: milestone.projectId ? reference("project", environmentId, milestone.projectId) : null,
    },
  }];

  const state = status && stateEvent(eventId("st"), at, agentId, threadId, status, title);
  if (state) events.push(state);

  if ((milestone.type === "thread.needs_input" && milestone.kind === "approval") ||
      milestone.type === "workflow.needs_input") {
    const approvalId = correlationId(milestone, environmentId);
    if (state) state.payload.approvalId = approvalId;
    events.push({
      id: eventId("ap"), type: "approval.requested", at, source: "t3-adapter",
      payload: {
        approvalId,
        agentId, stationId: "review-desk", title, detail, command: "Review in T3 Code",
      },
    });
  }

  if ((milestone.type === "thread.input_resolved" && milestone.kind === "approval") ||
      milestone.type === "workflow.input_resolved") {
    events.push({
      id: eventId("ar"), type: "approval.resolved", at, source: "t3-adapter",
      payload: {
        approvalId: correlationId(milestone, environmentId),
        resolution: resolutionFor(milestone), actor: "t3",
      },
    });
  }
  return events;
}

export function mapOccurrence(occurrence: McpEventOccurrence, context: MapContext = {}): StudioEvent[] {
  return isOccurrence(occurrence) ? mapMilestone(occurrence.data, occurrence.data.occurredAt, context) : [];
}

// t3_thread_list reports the selected model. Its providerInstanceId is a
// user-defined name, and one instance can offer several companies' models.
function modelFor(value: unknown): { family: ModelFamily; line?: ModelLine } {
  if (typeof value !== "string") return { family: "studio" };
  // T3's FX and OpenCode adapters can report e.g. gateway:google/gemini-…
  // or codex:gpt-…. Only strip known wrappers and require a matching owner.
  const slug = value.toLowerCase().replace(/^(?:gateway:|opencode\/)/, "");
  const [, scope, prefix] = /^(?:([a-z-]+)[/:])?([a-z0-9]+)(?=[._-]|$)/.exec(slug) ?? [];
  const owner = scope === "codex" ? "openai" : scope === "x-ai" ? "xai" : scope;
  if (prefix && /^o[134]$/.test(prefix) && (!owner || owner === "openai")) return { family: "openai" };
  if (!prefix || !Object.hasOwn(MODEL_LINE_FAMILY, prefix)) return { family: "studio" };
  const line = prefix as ModelLine;
  const family = MODEL_LINE_FAMILY[line];
  if (owner && owner !== family) return { family: "studio" };
  return { family, line };
}

function snapshotStatus(thread: Record<string, unknown>): [AgentStatus, string] | undefined {
  if (thread.waitingForInput === true) return ["waiting", "Needs input in T3 Code"];
  switch (thread.status) {
    case "waiting":
      // Awaited background work also keeps T3 in "waiting".
      return thread.waitingForInput === false || thread.blockedOnThreadWait === true
        ? ["working", "Waiting for background work"] : ["waiting", "Waiting for input"];
    case "queued":
    case "preparing":
    case "starting":
    case "running":
    case "working":
      return ["working", `Thread ${thread.status}`];
    case "failed":
      if (thread.settled === true) return ["idle", "Settled in T3 Code"];
      if (thread.snoozed === true) return ["idle", "Snoozed in T3 Code"];
      return ["blocked", "Thread turn failed"];
    case "idle":
    case "completed":
    case "interrupted":
    case "cancelled":
    case "rolled_back":
      return ["idle", `Thread ${thread.status.replace("_", " ")}`];
  }
}

export function mapThreadSnapshot(
  thread: Record<string, unknown>,
  environmentId: string,
  at = new Date().toISOString(),
): StudioEvent<"agent.state">[] {
  const state = snapshotStatus(thread);
  if (!state || !hasText(thread.threadId)) return [];
  const updatedAt = thread.updatedAt ?? at;
  if (!isTimestamp(updatedAt)) return [];
  const threadId = reference("thread", environmentId, thread.threadId);
  const [status, task] = state;
  const { family, line } = modelFor(thread.model);
  // Replaying an unchanged row is harmless, while running → idle → running
  // needs a new event for the final run, even after journal replay.
  const id = reference("snap", environmentId, threadId, updatedAt, task, family, ...(line ? [line] : []));
  const event = stateEvent(id, updatedAt, threadId, threadId, status, task);
  event.payload.modelFamily = family;
  if (line) event.payload.modelLine = line;
  event.payload.snapshot = true;
  return [event];
}

export function mapUnknownMilestone(input: unknown, context: MapContext = {}): StudioEvent[] {
  if (isOccurrence(input)) return mapOccurrence(input, context);
  if (isMilestone(input)) return mapMilestone(input, input.occurredAt, context);
  return [];
}
