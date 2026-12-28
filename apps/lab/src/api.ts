import type { AgentKind, ApprovalDecision, ComputerControlAction, LabState, StationId, StudioEvent } from "@r2-t3/shared";

/** Thin client for the Studio Bus. Tokens stay in the dev proxy and never reach the browser. */

async function post(path: string, body: unknown): Promise<void> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.ok) return;
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  throw new Error(data.error ?? `the Studio Bus answered ${response.status}`);
}

export async function fetchState(timeoutMs = 2500): Promise<LabState> {
  const response = await fetch("/api/state", { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error("Studio Bus unavailable");
  // A static host answers unknown paths with index.html, so check the shape too.
  const state = (await response.json()) as LabState;
  if (!Array.isArray(state.agents)) throw new Error("Studio Bus unavailable");
  return state;
}

export interface BusHandlers {
  onState: (state: LabState) => void;
  onEvent: (event: StudioEvent, state: LabState) => void;
  onOpen: () => void;
  /** `gone` is true when the browser has given up reconnecting by itself. */
  onDrop: (gone: boolean) => void;
}

export function subscribeBus(handlers: BusHandlers): () => void {
  const source = new EventSource("/api/events");
  source.addEventListener("open", handlers.onOpen);
  source.addEventListener("snapshot", (message) => {
    handlers.onState(JSON.parse((message as MessageEvent<string>).data) as LabState);
  });
  source.addEventListener("studio", (message) => {
    const { event, state } = JSON.parse((message as MessageEvent<string>).data) as {
      event: StudioEvent;
      state: LabState;
    };
    handlers.onEvent(event, state);
  });
  source.addEventListener("error", () => handlers.onDrop(source.readyState === EventSource.CLOSED));
  return () => source.close();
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
