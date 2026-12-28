import type {
  ApprovalDecision,
  ComputerControlAction,
  LabState,
  StudioEvent,
} from "@r2-t3/shared";

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Request failed (${response.status})`);
  }
  return data;
}

export async function fetchState(): Promise<LabState> {
  const response = await fetch("/api/state");
  if (!response.ok) throw new Error("studio bus unavailable");
  return (await response.json()) as LabState;
}

export function subscribeLab(
  onSnapshot: (state: LabState) => void,
  onEvent: (event: StudioEvent, state: LabState) => void,
): () => void {
  const source = new EventSource("/api/events");
  source.addEventListener("snapshot", (message) => {
    onSnapshot(JSON.parse((message as MessageEvent).data) as LabState);
  });
  source.addEventListener("studio", (message) => {
    const payload = JSON.parse((message as MessageEvent).data) as {
      event: StudioEvent;
      state: LabState;
    };
    onEvent(payload.event, payload.state);
  });
  return () => source.close();
}

export function nudgeAgent(agentId: string, text: string, channel: "text" | "voice") {
  return post(`/api/agents/${encodeURIComponent(agentId)}/nudge`, { text, channel });
}

export function resolveApproval(approvalId: string, decision: ApprovalDecision) {
  return post(`/api/approvals/${encodeURIComponent(approvalId)}`, { decision });
}

export function controlComputer(stationId: string, action: ComputerControlAction) {
  return post(`/api/computer/${encodeURIComponent(stationId)}/control`, { action });
}

export function startDemoBurst() {
  return post<{ ok: true; durationMs: number }>("/api/demo/burst", {});
}
