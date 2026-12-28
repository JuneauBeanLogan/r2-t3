import type { Agent, LabState, StudioEvent, StudioEventPayload } from "@r2-t3/shared";

// The T3 adapter uses opaque, environment-scoped references. Preserve those joins
// for Activity and Threads. Never serialize an upstream id from a generic producer.
function reference(value: string | null): string | null {
  if (!value) return null;
  return /^t3-(thread|workflow)_[a-f0-9]{32}$/i.test(value) ? value : "redacted";
}

function publicMilestone<T extends StudioEventPayload["thread.milestone"]>(milestone: T): T {
  return {
    ...milestone,
    threadId: reference(milestone.threadId),
    workflowRunId: reference(milestone.workflowRunId),
    projectId: milestone.projectId ? "redacted" : null,
    detail: milestone.detail.replace(/\b(thread|workflow|project)=[^\s·]+/gi, "$1=redacted"),
  };
}

export function publicAgent(agent: Agent): Agent {
  return { ...agent, threadId: reference(agent.threadId) };
}

export interface PublicDisplay {
  historyGapAt?: string;
  titles?: ReadonlyMap<string, string>;
}

export function redactState(state: LabState, display?: PublicDisplay): LabState {
  return {
    ...state,
    ...(display?.historyGapAt && { historyGapAt: display.historyGapAt }),
    agents: state.agents.map((agent) => {
      const title = display?.titles?.get(agent.id);
      const view = publicAgent(agent);
      if (title && agent.kind === "t3-thread") view.name = title;
      return view;
    }),
    milestones: state.milestones.map(publicMilestone),
    approvals: state.approvals.map((approval) => ({ ...approval, command: "redacted" })),
  };
}

export function redactEvent(event: StudioEvent): StudioEvent {
  switch (event.type) {
    case "thread.milestone":
      return { ...event, payload: publicMilestone(event.payload) };
    case "agent.state":
      return { ...event, payload: { ...event.payload, threadId: reference(event.payload.threadId ?? null) } };
    case "approval.requested":
      return { ...event, payload: { ...event.payload, command: "redacted" } };
    case "approval.resolved": {
      const { approvalId, decision, resolution, actor } = event.payload;
      return { ...event, payload: { approvalId, decision, resolution, actor } };
    }
    default:
      return event;
  }
}
