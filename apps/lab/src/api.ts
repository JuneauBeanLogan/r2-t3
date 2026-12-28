import type {
  ApprovalDecision,
  ComputerControlAction,
  LabState,
  StudioEvent,
} from "@r2-t3/shared";
import { localLab } from "./localLab.ts";

export type LabLink = "live" | "simulator" | "stale" | "disconnected";

let offline = false;
let link: LabLink = "disconnected";

export function isOfflineLab(): boolean {
  return offline;
}

export function labLink(): LabLink {
  return link;
}

export function markOfflineLab(): void {
  offline = true;
  link = "simulator";
}

export function markLink(next: LabLink): void {
  link = next;
  if (next !== "simulator") offline = false;
}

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
  try {
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error("studio bus unavailable");
    return (await response.json()) as LabState;
  } catch (error) {
    markLink("disconnected");
    throw error;
  }
}

export function subscribeLab(
  onSnapshot: (state: LabState) => void,
  onEvent: (event: StudioEvent, state: LabState) => void,
  onDrop?: () => void,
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
  source.onerror = () => onDrop?.();
  return () => source.close();
}

export function nudgeAgent(agentId: string, text: string, channel: "text" | "voice") {
  if (offline) {
    localLab.nudge(agentId, text);
    return Promise.resolve({});
  }
  return post(`/api/agents/${encodeURIComponent(agentId)}/nudge`, { text, channel });
}

export function resolveApproval(approvalId: string, decision: ApprovalDecision) {
  if (offline) {
    localLab.resolve(approvalId, decision);
    return Promise.resolve({});
  }
  return post(`/api/approvals/${encodeURIComponent(approvalId)}`, { decision });
}

export function controlComputer(stationId: string, action: ComputerControlAction) {
  if (offline) {
    localLab.control(action);
    return Promise.resolve({});
  }
  return post(`/api/computer/${encodeURIComponent(stationId)}/control`, { action });
}

export function startDemoBurst() {
  if (offline) {
    localLab.burst();
    return Promise.resolve({ ok: true as const, durationMs: 15_000 });
  }
  return post<{ ok: true; durationMs: number }>("/api/demo/burst", {});
}

export function startMissionChain() {
  if (offline) {
    return localLab.chain();
  }
  return post("/api/mission/chain", {});
}

export function rebalanceFleet(nodeId: string) {
  if (offline) {
    localLab.rebalance(nodeId);
    return Promise.resolve({});
  }
  return post("/api/fleet/rebalance", { nodeId });
}

export async function ingestStudioEvent(event: {
  type: "agent.state" | "agent.message" | "thread.milestone";
  source: string;
  payload: Record<string, unknown>;
}) {
  if (offline) return;
  await post("/api/ingest", event);
}

export async function publishDebateTurn(
  agent: LabState["agents"][number],
  speech: string,
) {
  if (offline) {
    localLab.move(agent.id, "review-desk", speech);
    return;
  }
  await post("/api/ingest", {
    type: "agent.state",
    source: "simulator",
    payload: {
      agentId: agent.id,
      kind: agent.kind,
      modelFamily: agent.modelFamily,
      stationId: "review-desk",
      status: "talking",
      speech: `[synthetic] ${speech}`,
      task: "Scripted Pair Up demo",
    },
  });
  await post("/api/ingest", {
    type: "agent.message",
    source: "simulator",
    payload: { agentId: agent.id, from: agent.name, text: speech },
  });
}
