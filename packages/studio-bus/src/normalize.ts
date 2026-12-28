import {
  AGENT_KINDS,
  MODEL_FAMILIES,
  STATION_IDS,
  STUDIO_EVENT_TYPES,
  type AgentKind,
  type ModelFamily,
  type AgentStatus,
  type ApprovalDecision,
  type ComputerControlAction,
  type FrameKind,
  type StationId,
  type StudioEvent,
  type StudioEventType,
} from "@r2-t3/shared";
import { newId, nowIso } from "./ids.ts";

const STATUSES: AgentStatus[] = [
  "idle",
  "working",
  "talking",
  "waiting",
  "paused",
  "taken-over",
  "blocked",
];

const CONTROL_ACTIONS: ComputerControlAction[] = ["pause", "takeover", "handback", "resume"];
const DECISIONS: ApprovalDecision[] = ["approve", "deny"];
const RESOLUTIONS = ["approved", "denied", "expired", "cancelled", "neutral"] as const;
const FRAME_KINDS: FrameKind[] = ["terminal", "browser"];

export class NormalizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NormalizeError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new NormalizeError(`${field} must be a non-empty string`);
  }
  return value;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asStation(value: unknown, field: string): StationId {
  const text = asString(value, field);
  if (!(STATION_IDS as readonly string[]).includes(text)) {
    throw new NormalizeError(`${field} is not a known station`);
  }
  return text as StationId;
}

function asKind(value: unknown): AgentKind {
  const text = asString(value, "kind");
  if (!(AGENT_KINDS as readonly string[]).includes(text)) {
    throw new NormalizeError("kind is not a known agent kind");
  }
  return text as AgentKind;
}

function asFamily(value: unknown): ModelFamily | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const text = asString(value, "modelFamily");
  if (!(MODEL_FAMILIES as readonly string[]).includes(text)) {
    throw new NormalizeError("modelFamily is not a known model family");
  }
  return text as ModelFamily;
}

function asStatus(value: unknown): AgentStatus {
  const text = asString(value, "status");
  if (!STATUSES.includes(text as AgentStatus)) {
    throw new NormalizeError("status is not a known agent status");
  }
  return text as AgentStatus;
}

function asType(value: unknown): StudioEventType {
  const text = asString(value, "type");
  if (!(STUDIO_EVENT_TYPES as readonly string[]).includes(text)) {
    throw new NormalizeError(`unknown studio event type: ${text}`);
  }
  return text as StudioEventType;
}

function payloadOf(input: Record<string, unknown>): Record<string, unknown> {
  if (isRecord(input.payload)) return input.payload;
  return input;
}

function normalizePayload(type: StudioEventType, raw: Record<string, unknown>): StudioEvent["payload"] {
  switch (type) {
    case "agent.state":
      return {
        agentId: asString(raw.agentId, "agentId"),
        kind: asKind(raw.kind),
        modelFamily: asFamily(raw.modelFamily),
        name: asOptionalString(raw.name),
        role: asOptionalString(raw.role),
        stationId: asStation(raw.stationId, "stationId"),
        status: asStatus(raw.status),
        task: asOptionalString(raw.task),
        speech: raw.speech === null ? null : asOptionalString(raw.speech) ?? undefined,
        threadId: raw.threadId === null ? null : asOptionalString(raw.threadId) ?? undefined,
        computerStationId:
          raw.computerStationId === null
            ? null
            : raw.computerStationId === undefined
              ? undefined
              : asStation(raw.computerStationId, "computerStationId"),
      };
    case "agent.message":
      return {
        agentId: asString(raw.agentId, "agentId"),
        from: asString(raw.from ?? raw.agentId, "from"),
        text: asString(raw.text, "text"),
      };
    case "thread.milestone":
      return {
        source: asString(raw.source ?? raw.milestoneType ?? "thread.run_settled", "source"),
        threadId: raw.threadId === null || raw.threadId === undefined ? null : asString(raw.threadId, "threadId"),
        projectId: raw.projectId === null || raw.projectId === undefined ? null : asString(raw.projectId, "projectId"),
        workflowRunId:
          raw.workflowRunId === null || raw.workflowRunId === undefined
            ? null
            : asString(raw.workflowRunId, "workflowRunId"),
        title: asString(raw.title, "title"),
        detail: typeof raw.detail === "string" ? raw.detail : "",
      };
    case "approval.requested":
      return {
        approvalId: asString(raw.approvalId ?? raw.id, "approvalId"),
        agentId: asString(raw.agentId, "agentId"),
        stationId: asStation(raw.stationId ?? "computer-rig", "stationId"),
        title: asString(raw.title, "title"),
        detail: typeof raw.detail === "string" ? raw.detail : "",
        command: asString(raw.command, "command"),
      };
    case "approval.resolved": {
      const decision = asString(raw.decision, "decision");
      if (!DECISIONS.includes(decision as ApprovalDecision)) {
        throw new NormalizeError("decision must be approve or deny");
      }
      const resolutionRaw = typeof raw.resolution === "string" ? raw.resolution : decision === "approve" ? "approved" : "denied";
      if (!(RESOLUTIONS as readonly string[]).includes(resolutionRaw)) {
        throw new NormalizeError("unknown approval resolution");
      }
      return {
        approvalId: asString(raw.approvalId ?? raw.id, "approvalId"),
        decision: decision as ApprovalDecision,
        resolution: resolutionRaw as (typeof RESOLUTIONS)[number],
        actor: asString(raw.actor ?? "operator", "actor"),
        requestId: asOptionalString(raw.requestId),
        stepId: asOptionalString(raw.stepId),
      };
    }
    case "computer.frame": {
      const kind = asString(raw.kind ?? "terminal", "kind");
      if (!FRAME_KINDS.includes(kind as FrameKind)) {
        throw new NormalizeError("frame kind must be terminal or browser");
      }
      const lines = Array.isArray(raw.lines) ? raw.lines.map((line) => String(line)) : [];
      return {
        stationId: asStation(raw.stationId ?? "computer-rig", "stationId"),
        kind: kind as FrameKind,
        title: asString(raw.title ?? "Computer", "title"),
        lines,
      };
    }
    case "computer.control": {
      const action = asString(raw.action, "action");
      if (!CONTROL_ACTIONS.includes(action as ComputerControlAction)) {
        throw new NormalizeError("unknown computer control action");
      }
      return {
        stationId: asStation(raw.stationId ?? "computer-rig", "stationId"),
        action: action as ComputerControlAction,
        actor: asString(raw.actor ?? "operator", "actor"),
        agentId: asOptionalString(raw.agentId),
      };
    }
    case "fleet.rebalanced": {
      const loadsRaw = raw.loads;
      const loads: Record<string, number> = {};
      if (loadsRaw && typeof loadsRaw === "object" && !Array.isArray(loadsRaw)) {
        for (const [key, value] of Object.entries(loadsRaw as Record<string, unknown>)) {
          if (typeof value === "number" && Number.isFinite(value)) loads[key] = value;
        }
      }
      return {
        nodeId: asString(raw.nodeId, "nodeId"),
        fromNodeId: asString(raw.fromNodeId ?? raw.nodeId, "fromNodeId"),
        reason: asString(raw.reason ?? "shift swarm load", "reason"),
        loads,
      };
    }
  }
}

const SOURCES = new Set([
  ...AGENT_KINDS,
  "studio-bus",
  "t3-adapter",
  "simulator",
]);

export function normalizeEvent(input: unknown): StudioEvent {
  if (!isRecord(input)) {
    throw new NormalizeError("event must be an object");
  }
  const type = asType(input.type);
  const payload = normalizePayload(type, payloadOf(input));
  const sourceRaw = typeof input.source === "string" ? input.source : "studio-bus";
  const source = SOURCES.has(sourceRaw) ? (sourceRaw as StudioEvent["source"]) : "studio-bus";
  return {
    id: typeof input.id === "string" && input.id ? input.id : newId("evt"),
    type,
    at: typeof input.at === "string" && input.at ? input.at : nowIso(),
    source,
    payload,
  } as StudioEvent;
}
