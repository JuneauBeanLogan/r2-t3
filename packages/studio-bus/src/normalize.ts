import {
  AGENT_KINDS,
  FLEET_NODE_IDS,
  MODEL_FAMILIES,
  MODEL_LINE_FAMILY,
  STATION_IDS,
  STUDIO_EVENT_TYPES,
  type AgentKind,
  type ModelFamily,
  type ModelLine,
  type AgentStatus,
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

function asEventId(value: unknown): string {
  if (value === undefined) return newId("evt");
  // The ID is emitted verbatim in an SSE field and returned in Last-Event-ID.
  const id = asString(value, "id");
  if (id.length > 512 || id.trim() !== id || /[^\x20-\x7e]/.test(id)) {
    throw new NormalizeError("id must be a printable ASCII identifier of at most 512 characters");
  }
  return id;
}

function asTimestamp(value: unknown): string {
  if (value === undefined) return nowIso();
  const at = asString(value, "at");
  const day = at.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(at) ||
    !Number.isFinite(Date.parse(at)) ||
    new Date(day).toISOString().slice(0, 10) !== day
  ) {
    throw new NormalizeError("at must be an ISO-8601 timestamp with a time zone");
  }
  return at;
}

function asNode(value: unknown, field: string): string {
  const id = asString(value, field);
  if (!(FLEET_NODE_IDS as readonly string[]).includes(id)) {
    throw new NormalizeError(`${field} is not a known fleet node`);
  }
  return id;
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

function modelIdentity(raw: Record<string, unknown>) {
  const modelFamily = asFamily(raw.modelFamily);
  if (raw.modelLine === undefined) return { modelFamily };
  const line = asString(raw.modelLine, "modelLine");
  if (raw.snapshot !== true || !Object.hasOwn(MODEL_LINE_FAMILY, line)) {
    throw new NormalizeError("modelLine requires a recognized T3 thread selection");
  }
  const modelLine = line as ModelLine;
  if (MODEL_LINE_FAMILY[modelLine] !== modelFamily) {
    throw new NormalizeError("modelLine does not match modelFamily");
  }
  return { modelFamily, modelLine };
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

function normalizePayload(
  type: StudioEventType,
  raw: Record<string, unknown>,
  source: StudioEvent["source"],
): StudioEvent["payload"] {
  switch (type) {
    case "agent.state":
      if (raw.snapshot !== undefined && (source !== "t3-adapter" || raw.snapshot !== true)) {
        throw new NormalizeError("snapshot is reserved for T3 thread lists");
      }
      return {
        agentId: asString(raw.agentId, "agentId"),
        ...(source === "t3-adapter" && raw.environmentId !== undefined
          ? { environmentId: asString(raw.environmentId, "environmentId") } : {}),
        kind: asKind(raw.kind),
        ...(raw.snapshot === true ? { snapshot: true as const } : {}),
        ...(source === "t3-adapter" && raw.approvalId !== undefined
          ? { approvalId: asString(raw.approvalId, "approvalId") } : {}),
        ...modelIdentity(raw),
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
    case "agent.message": {
      if (raw.nudge !== undefined) {
        if (!isRecord(raw.nudge) || (raw.nudge.channel !== "voice" && raw.nudge.channel !== "text")) {
          throw new NormalizeError("nudge requires a text or voice channel");
        }
        const text = asString(raw.nudge.text, "nudge.text").trim();
        const channel = raw.nudge.channel;
        return {
          agentId: asString(raw.agentId, "agentId"),
          from: "operator",
          text: `${channel === "voice" ? "Voice" : "Text"} nudge: ${text}`,
          nudge: { text, channel },
        };
      }
      return {
        agentId: asString(raw.agentId, "agentId"),
        from: asString(raw.from ?? raw.agentId, "from"),
        text: asString(raw.text, "text"),
      };
    }
    case "thread.milestone":
      return {
        ...(source === "t3-adapter" && raw.environmentId !== undefined
          ? { environmentId: asString(raw.environmentId, "environmentId") } : {}),
        ...((raw.outcome === "completed" || raw.outcome === "failed") && { outcome: raw.outcome }),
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
      const decision = raw.decision;
      if (decision !== "approve" && decision !== "deny" && !(decision === undefined && source === "t3-adapter")) {
        throw new NormalizeError("decision must be approve or deny");
      }
      const resolutionRaw = raw.resolution === undefined && decision !== undefined
        ? (decision === "approve" ? "approved" : "denied")
        : asString(raw.resolution, "resolution");
      if (!(RESOLUTIONS as readonly string[]).includes(resolutionRaw)) {
        throw new NormalizeError("unknown approval resolution");
      }
      if (decision === undefined && (resolutionRaw === "approved" || resolutionRaw === "denied")) {
        throw new NormalizeError("binary resolution requires a decision");
      }
      if ((resolutionRaw === "approved") !== (decision === "approve")) {
        throw new NormalizeError("approval decision and resolution disagree");
      }
      return {
        approvalId: asString(raw.approvalId ?? raw.id, "approvalId"),
        ...(decision === undefined ? {} : { decision }),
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
      if (raw.lines !== undefined && (!Array.isArray(raw.lines) || raw.lines.some((line) => typeof line !== "string"))) {
        throw new NormalizeError("frame lines must be an array of strings");
      }
      const lines = Array.isArray(raw.lines) ? [...raw.lines] : [];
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
      if (!isRecord(raw.loads)) throw new NormalizeError("loads must be an object");
      const loads: Record<string, number> = {};
      for (const [key, value] of Object.entries(raw.loads)) {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
          throw new NormalizeError("load must be a percentage from 0 to 100");
        }
        loads[asNode(key, "load node")] = value;
      }
      return {
        nodeId: asNode(raw.nodeId, "nodeId"),
        fromNodeId: asNode(raw.fromNodeId ?? raw.nodeId, "fromNodeId"),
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
  const sourceRaw = typeof input.source === "string" ? input.source : "studio-bus";
  const source = SOURCES.has(sourceRaw) ? (sourceRaw as StudioEvent["source"]) : "studio-bus";
  const payload = normalizePayload(type, payloadOf(input), source);
  return {
    id: asEventId(input.id),
    type,
    at: asTimestamp(input.at),
    source,
    payload,
  } as StudioEvent;
}
