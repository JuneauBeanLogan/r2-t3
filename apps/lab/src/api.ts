import type { ResearchDigest, ResearchAction } from "@r2-t3/shared";
import { groupCards } from "@r2-t3/shared";
import { AGENT_KINDS, MODEL_FAMILIES, STATION_IDS, STUDIO_EVENT_TYPES } from "@r2-t3/shared";
import type {
  AgentKind, AgentStatus, ApprovalDecision, ApprovalStatus, ComputerControlAction, LabState, StationId, StudioEvent,
} from "@r2-t3/shared";

/** Thin client for the Studio Bus. Tokens stay in the dev proxy and never reach the browser. */

async function post(path: string, body: unknown): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
    });
    if (response.ok && response.headers.get("content-type")?.includes("application/json")) return;
    const data = await response.json().catch(() => null);
    throw new Error(typeof data?.error === "string" ? data.error : `the Studio Bus answered ${response.status}`);
  } finally {
    clearTimeout(timeout);
  }
}

// These statuses index display maps. Keep the accepted keys in sync with shared.
const AGENT_STATUS = {
  idle: true, working: true, talking: true, waiting: true, paused: true, "taken-over": true, blocked: true,
} satisfies Record<AgentStatus, true>;
const APPROVAL_STATUS = {
  pending: true, approved: true, denied: true, expired: true, cancelled: true, neutral: true,
} satisfies Record<ApprovalStatus, true>;

function textFields<T>(row: T, ...fields: (keyof T)[]) {
  return !!row && fields.every((key) => typeof row[key] === "string");
}

function optionalText(value: unknown) {
  return value == null || typeof value === "string";
}

// Validate the fields the lab reads or renders before replacing its last good snapshot.
function parseState(value: unknown): LabState {
  const state = value as LabState;
  if (
    !state || !["simulator", "t3-live", "t3-degraded"].includes(state.mode) ||
    typeof state.updatedAt !== "string" || !optionalText(state.historyGapAt) ||
    ![state.fleet, state.messages, state.stations, state.agents, state.approvals, state.computers, state.milestones]
      .every(Array.isArray) ||
    !state.agents.every((agent) =>
      textFields(agent, "id", "name", "status", "task", "updatedAt") && AGENT_STATUS[agent.status] === true &&
      AGENT_KINDS.includes(agent.kind) && STATION_IDS.includes(agent.stationId) && MODEL_FAMILIES.includes(agent.modelFamily) &&
      optionalText(agent.speech) && optionalText(agent.threadId)) ||
    !state.approvals.every((request) =>
      textFields(request, "id", "agentId", "status", "title", "detail", "requestedAt") && APPROVAL_STATUS[request.status] === true) ||
    !state.computers.every((rig) => textFields(rig, "mode") && STATION_IDS.includes(rig.stationId)) ||
    !state.milestones.every((event) =>
      textFields(event, "id", "title", "detail", "at") && optionalText(event.threadId) && optionalText(event.workflowRunId))
  ) {
    throw new Error("Invalid Studio Bus snapshot");
  }
  return state;
}

export async function fetchState(signal: AbortSignal): Promise<LabState> {
  const response = await fetch("/api/state", { signal, cache: "no-store", redirect: "error" });
  if (!response.ok) throw new Error("Studio Bus unavailable");
  return parseState(await response.json());
}

interface BusHandlers {
  onState: (state: LabState, event?: StudioEvent) => void;
  onHeartbeat: () => void;
  onDrop: (closed: boolean) => void;
}

export function subscribeBus(handlers: BusHandlers, snapshotsOnly: boolean): () => void {
  const source = new EventSource(snapshotsOnly ? "/api/events?view=snapshot" : "/api/events");
  const receive: EventListener = (message) => {
    let state: LabState;
    let event: StudioEvent | undefined;
    try {
      const data = JSON.parse((message as MessageEvent<string>).data);
      if (message.type === "snapshot") {
        state = parseState(data);
      } else {
        event = data?.event;
        if (
          !event || !STUDIO_EVENT_TYPES.includes(event.type) ||
          !event.payload || typeof event.payload !== "object" || Array.isArray(event.payload) ||
          (event.type === "agent.message" && !textFields(event.payload, "agentId", "from", "text"))
        ) {
          throw new Error("Invalid Studio Bus event");
        }
        state = parseState(data.state);
      }
    } catch {
      stop();
      handlers.onDrop(true);
      return;
    }
    handlers.onState(state, event);
  };
  const onError = () => handlers.onDrop(source.readyState === EventSource.CLOSED);
  source.addEventListener("snapshot", receive);
  source.addEventListener("studio", receive);
  source.addEventListener("heartbeat", handlers.onHeartbeat);
  source.addEventListener("error", onError);
  function stop() {
    source.removeEventListener("snapshot", receive);
    source.removeEventListener("studio", receive);
    source.removeEventListener("heartbeat", handlers.onHeartbeat);
    source.removeEventListener("error", onError);
    if (source.readyState !== EventSource.CLOSED) source.close();
  }
  return stop;
}

export function postNudge(agentId: string, text: string, channel: "text" | "voice"): Promise<void> {
  return post(`/api/agents/${encodeURIComponent(agentId)}/nudge`, { text, channel });
}

export function postApproval(approvalId: string, decision: ApprovalDecision): Promise<void> {
  return post(`/api/approvals/${encodeURIComponent(approvalId)}`, { decision });
}

export function postControl(stationId: StationId, action: ComputerControlAction): Promise<void> {
  return post(`/api/computer/${encodeURIComponent(stationId)}/control`, { action });
}

export function postStatus(
  agent: { id: string; kind: AgentKind; stationId: StationId },
  status: "paused" | "working",
): Promise<void> {
  return post("/api/ingest", {
    type: "agent.state",
    source: "studio-bus",
    payload: { agentId: agent.id, kind: agent.kind, stationId: agent.stationId, status },
  });
}

export async function postSimulatorGroup() {
  for (const card of groupCards(crypto.randomUUID(), new Date().toISOString())) {
    await post("/api/board/cards", card);
  }
}

export async function readDigests(): Promise<ResearchDigest[]> {
  const response = await fetch("/api/research/digests", { cache: "no-store", redirect: "error" });
  if (!response.ok) throw new Error("Research unavailable");
  return (await response.json()).digests;
}

export function updateDigest(id: string, action: Exclude<ResearchAction, "add">) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new Error("Invalid digest");
  const path = "/api/research/digests/" + id;
  return action === "pitch" ? post(path + "/pitch", {}) : post(path + "/status", { status: action });
}
