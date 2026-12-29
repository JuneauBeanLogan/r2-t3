/** Shared R2-T3 types. The Living Lab web app and the future Expo client both import these. */

export const AGENT_KINDS = [
  "grok-bot",
  "dot",
  "muse",
  "duet",
  "astra",
  "t3-thread",
  "slack-bridge",
] as const;

export type AgentKind = (typeof AGENT_KINDS)[number];

export const MODEL_FAMILIES = [
  "xai",
  "anthropic",
  "openai",
  "google",
  "studio",
  "squad",
] as const;

export type ModelFamily = (typeof MODEL_FAMILIES)[number];

/** Public model lines only. T3 instance names and custom model IDs stay private. */
export const MODEL_LINE_FAMILY = {
  gemini: "google",
  claude: "anthropic",
  gpt: "openai",
  codex: "openai",
  grok: "xai",
} as const satisfies Record<string, ModelFamily>;

export type ModelLine = keyof typeof MODEL_LINE_FAMILY;

export const STATION_IDS = [
  "code-bench",
  "review-desk",
  "build-bay",
  "computer-rig",
  "studio-board",
  "slack-radio",
] as const;

export type StationId = (typeof STATION_IDS)[number];

export const STUDIO_EVENT_TYPES = [
  "agent.state",
  "agent.message",
  "thread.milestone",
  "approval.requested",
  "approval.resolved",
  "computer.frame",
  "computer.control",
  "fleet.rebalanced",
] as const;

export type StudioEventType = (typeof STUDIO_EVENT_TYPES)[number];

export type AgentStatus =
  | "idle"
  | "working"
  | "talking"
  | "waiting"
  | "paused"
  | "taken-over"
  | "blocked";

export type ComputerMode = "idle" | "running" | "paused" | "taken-over";

export type ApprovalStatus = "pending" | "approved" | "denied" | "expired" | "cancelled" | "neutral";

export type ApprovalDecision = "approve" | "deny";

export type ApprovalResolution = "approved" | "denied" | "expired" | "cancelled" | "neutral";

export type ComputerControlAction = "pause" | "takeover" | "handback" | "resume";

export type FrameKind = "terminal" | "browser";

export type MilestoneSource =
  | "thread.run_settled"
  | "thread.needs_input"
  | "thread.input_resolved"
  | "thread.guest_request"
  | "thread.guest_request_resolved"
  | "pr.watch_wake"
  | "workflow.run_started"
  | "workflow.needs_input"
  | "workflow.input_resolved"
  | "workflow.run_paused"
  | "workflow.run_resumed"
  | "workflow.run_ended";

/** Simulator availability is separate from any real service connection. */
export type StudioCapability = "studio.assign" | "studio.plan" | "studio.review" | "studio.design" | "studio.build";
export type ServiceCapability = `${string}.${string}`;
export type Capability = StudioCapability | ServiceCapability;

/** Host-normalized candidate, distinct from a third-party wire declaration. */
export interface CapabilityManifest {
  id: string;
  vendor: string;
  trustTier: "simulator" | "read-only" | "scoped-action";
  capabilities: readonly Capability[];
  requiresHumanApproval: readonly Capability[];
  readCapabilities?: readonly ServiceCapability[];
  connected: boolean;
}

/** A wire declaration describes a third party. It cannot grant access or occupy a studio seat. */
export interface CapabilityDeclaration {
  id: string;
  vendor: string;
  capabilities: readonly ServiceCapability[];
  trust_tier: "read-only" | "scoped-action";
  requires_human_approval: readonly ServiceCapability[];
  connected: boolean;
}

export interface ServiceRequest {
  vendor: string;
  capability: ServiceCapability;
  target: string;
  environment: string;
  providerId?: string;
}

/** Host-owned fixture policy. A provider cannot supply this part of the registry. */
export interface ServiceGrant extends ServiceRequest {
  providerId: string;
  access: "read" | "action";
  connected: boolean;
}

/** A run belongs to exactly one thread on one machine. Never use recency as identity. */
export interface RunRef {
  environmentId: string;
  threadId: string;
  runId: string;
}

export const BOARD_FAMILIES = ["anthropic", "openai", "google", "xai", "studio", "human"] as const;
export type BoardFamily = (typeof BOARD_FAMILIES)[number];
export interface SquadSeat {
  agentId: string;
  modelFamily: BoardFamily;
  role: "builder" | "verifier" | "scout";
}

interface BoardEntry {
  id: string;
  topicId: string;
  authorAgent: string;
  modelFamily: BoardFamily;
  source: "simulator" | "t3" | "bridge";
  artifactRef?: string;
  url?: string;
  text: string;
  at: string;
  hop: 0 | 1 | 2 | 3;
}

export type BoardCard = BoardEntry & ({ artifactRef: string } | { url: string }) & (
  | { type: "pitch" }
  | { type: "critique"; replyToId: string; modelFamily: BoardFamily }
  | { type: "squad_call"; lead: string; seats: [SquadSeat, SquadSeat, SquadSeat?]; gate: string; stopRule: string }
  | { type: "receipt"; replyToId: string; run: RunRef; outcome: "passed" | "failed" | "partial" }
  | { type: "decision"; replyToId: string }
);

/** A relationship between evidence and its review, independent of the renderer. */
export interface CritiqueArc {
  topicId: string;
  targetCardId: string;
  critiqueCardId: string;
}

export interface Station {
  id: StationId;
  name: string;
  short: string;
  blurb: string;
  x: number;
  y: number;
}

export interface Agent {
  environmentId?: string;
  id: string;
  kind: AgentKind;
  modelFamily: ModelFamily;
  /** Recognized selection from the latest T3 thread list. */
  modelLine?: ModelLine;
  name: string;
  role: string;
  stationId: StationId;
  status: AgentStatus;
  task: string;
  speech: string | null;
  threadId: string | null;
  computerStationId: StationId | null;
  updatedAt: string;
}

export interface AgentMessage {
  id: string;
  agentId: string;
  from: string;
  text: string;
  at: string;
}

export interface ThreadMilestone {
  outcome?: "completed" | "failed";
  environmentId?: string;
  id: string;
  source: MilestoneSource | string;
  threadId: string | null;
  projectId: string | null;
  workflowRunId: string | null;
  title: string;
  detail: string;
  at: string;
}

export interface Approval {
  id: string;
  agentId: string;
  stationId: StationId;
  title: string;
  detail: string;
  command: string;
  status: ApprovalStatus;
  requestedAt: string;
  resolvedAt: string | null;
}

export interface ComputerFrame {
  stationId: StationId;
  kind: FrameKind;
  title: string;
  lines: string[];
  capturedAt: string;
}

export interface ComputerRig {
  stationId: StationId;
  occupantId: string | null;
  mode: ComputerMode;
  frame: ComputerFrame | null;
  lastNudge: string | null;
  updatedAt: string;
}

export type StudioEventSource = AgentKind | "studio-bus" | "t3-adapter" | "simulator";

export type StudioEvent<T extends StudioEventType = StudioEventType> = {
  [K in T]: {
    id: string;
    type: K;
    at: string;
    source: StudioEventSource;
    payload: StudioEventPayload[K];
  };
}[T];

export interface StudioEventPayload {
  "agent.state": {
    environmentId?: string;
    agentId: string;
    kind: AgentKind;
    modelFamily?: ModelFamily;
    /** Only a snapshot can replace or clear the selected line. */
    modelLine?: ModelLine;
    name?: string;
    role?: string;
    stationId: StationId;
    status: AgentStatus;
    task?: string;
    speech?: string | null;
    threadId?: string | null;
    /** Authoritative observation from a T3 thread list. */
    snapshot?: true;
    /** Opaque link to the input this waiting status represents. */
    approvalId?: string;
    computerStationId?: StationId | null;
  };
  "agent.message": {
    agentId: string;
    from: string;
    text: string;
    /** Present only on an operator nudge, so the task and message replay together. */
    nudge?: Required<NudgeRequest>;
  };
  "thread.milestone": {
    outcome?: ThreadMilestone["outcome"];
    environmentId?: string;
    source: string;
    threadId: string | null;
    projectId: string | null;
    workflowRunId: string | null;
    title: string;
    detail: string;
  };
  "approval.requested": {
    approvalId: string;
    agentId: string;
    stationId: StationId;
    title: string;
    detail: string;
    command: string;
  };
  "approval.resolved": {
    approvalId: string;
    /** An observed T3 resolution may carry no operator decision. */
    decision?: ApprovalDecision;
    resolution: ApprovalResolution;
    actor: string;
    requestId?: string;
    stepId?: string;
  };
  "computer.frame": {
    stationId: StationId;
    kind: FrameKind;
    title: string;
    lines: string[];
  };
  "computer.control": {
    stationId: StationId;
    action: ComputerControlAction;
    actor: string;
    agentId?: string;
  };
  "fleet.rebalanced": {
    nodeId: string;
    fromNodeId: string;
    reason: string;
    loads: Record<string, number>;
  };
}

export const FLEET_NODE_IDS = ["zamboni", "rushbox", "cloud"] as const;

export type FleetNodeId = (typeof FLEET_NODE_IDS)[number];

export interface FleetQuotas {
  grok: number;
  duet: number;
  astra: number;
  gemini: number;
  muse: number;
}

export interface FleetNode {
  id: FleetNodeId;
  name: string;
  load: number;
  cpuHeadroom: number;
  thermalC: number;
  worktrees: string[];
  quotas: FleetQuotas;
}

export const DEFAULT_FLEET: FleetNode[] = [
  {
    id: "zamboni",
    name: "ZAMBONI",
    load: 68,
    cpuHeadroom: 32,
    thermalC: 61,
    worktrees: ["forge/schema-weld", "grok/chassis"],
    quotas: { grok: 54, duet: 71, astra: 38, gemini: 46, muse: 22 },
  },
  {
    id: "rushbox",
    name: "RUSHBOX",
    load: 41,
    cpuHeadroom: 59,
    thermalC: 48,
    worktrees: ["duet/quiet-patch"],
    quotas: { grok: 31, duet: 44, astra: 52, gemini: 27, muse: 18 },
  },
  {
    id: "cloud",
    name: "CLOUD",
    load: 27,
    cpuHeadroom: 73,
    thermalC: 39,
    worktrees: ["neon/edge-audit"],
    quotas: { grok: 22, duet: 19, astra: 14, gemini: 33, muse: 41 },
  },
];

export interface EnvironmentHealth {
  lastSyncAt?: string;
  environmentId: string;
  label: string;
  status: "live" | "degraded" | "stale";
  lastError?: string;
  historyGapAt?: string;
}

export interface JournalHealth {
  bytes: number;
  events: number;
  compactions: number;
  compactedAt?: string;
  recoveredTails: number;
  compactionFailed: boolean;
  overBudget: boolean;
}

export interface LabState {
  researchPulse?: ReturnType<typeof researchSummary>;
  opsTelemetry?: ReturnType<typeof analyzeOps>;
  board?: ReturnType<typeof boardSummary>;
  journal?: JournalHealth;
  environments?: EnvironmentHealth[];
  mode: "simulator" | "t3-live" | "t3-degraded";
  /** T3 could not replay an entire interval. Historical activity may be incomplete. */
  historyGapAt?: string;
  stations: Station[];
  agents: Agent[];
  messages: AgentMessage[];
  milestones: ThreadMilestone[];
  approvals: Approval[];
  computers: ComputerRig[];
  fleet: FleetNode[];
  updatedAt: string;
}

export interface NudgeRequest {
  text: string;
  channel?: "text" | "voice";
}

export interface ApprovalRequest {
  decision: ApprovalDecision;
}

export interface ComputerControlRequest {
  action: ComputerControlAction;
}

export const STATIONS: Station[] = [
  {
    id: "code-bench",
    name: "Code Bench",
    short: "CODE",
    blurb: "Threads cut worktrees and write the next patch.",
    x: 18,
    y: 20,
  },
  {
    id: "review-desk",
    name: "Review Desk",
    short: "REVIEW",
    blurb: "Diffs, comments, and a second pair of eyes.",
    x: 50,
    y: 16,
  },
  {
    id: "build-bay",
    name: "Build Bay",
    short: "BUILD",
    blurb: "Typecheck, tests, and the production bundle.",
    x: 82,
    y: 20,
  },
  {
    id: "computer-rig",
    name: "Computer Control Rig",
    short: "RIG",
    blurb: "Live screen peek, pause, take over, hand back.",
    x: 32,
    y: 52,
  },
  {
    id: "studio-board",
    name: "Studio Board",
    short: "BOARD",
    blurb: "Pin a draft, challenge an assumption and check the evidence.",
    x: 50,
    y: 80,
  },
  {
    id: "slack-radio",
    name: "Slack Radio",
    short: "RADIO",
    blurb: "Squad traffic in and out of the studio.",
    x: 70,
    y: 52,
  },
];

// Office aliases describe a provider family, never an exact model or account.
export type OfficeFamily = "opus" | "astra" | "neon" | "sol" | "unknown";
export function officeFamily(family: unknown): OfficeFamily {
  switch (family) {
    case "anthropic": return "opus";
    case "openai": return "astra";
    case "google": return "neon";
    case "xai": return "sol";
    default: return "unknown";
  }
}

export interface GroupProject {
  builder: OfficeFamily;
  reviewer: OfficeFamily;
  reviewed: boolean;
  remaining: number;
}

export function boardSummary(cards: readonly BoardCard[]) {
  const projects: GroupProject[] = [];
  const topics = new Map<string, BoardCard[]>();
  for (const card of cards) {
    if (!topics.has(card.topicId)) topics.set(card.topicId, []);
    topics.get(card.topicId)!.push(card);
  }
  for (const topic of topics.values()) {
    const head = topic.at(-1)!;
    if (!head.hop) continue;
    const call = [...topic].reverse().find(c => c.type === "squad_call" || !c.hop);
    if (call?.type !== "squad_call") continue;
    const build = call.seats.find(s => s?.role === "builder");
    const verify = call.seats.find(s => s?.role === "verifier");
    if (!build || !verify || build.agentId === verify.agentId) continue;
    const builder = officeFamily(build.modelFamily);
    const reviewer = officeFamily(verify.modelFamily);
    if (builder === reviewer || builder === "unknown" || reviewer === "unknown") continue;
    const reviewed = topic.some(c => c.type === "critique" && c.replyToId === call.id &&
      c.authorAgent === verify.agentId && c.authorAgent !== call.authorAgent &&
      c.modelFamily === verify.modelFamily && c.modelFamily !== call.modelFamily &&
      ((!!call.artifactRef && c.artifactRef === call.artifactRef) || (!!call.url && c.url === call.url)));
    projects.push({ builder, reviewer, reviewed, remaining: 3 - head.hop });
  }
  const recent = cards.slice(-3).reverse().map(card => ({
    stage: card.type, owner: officeFamily(card.modelFamily), hop: card.hop,
  }));
  return { count: cards.length, projects, recent };
}

/** Fixed simulator rehearsal. Never accepts arbitrary author or target data. */
export function groupCards(key: string, at: string): BoardCard[] {
  const base = { source: "simulator" as const, topicId: key, at, artifactRef: "prototype-" + key };
  return [
    { ...base, type: "squad_call", id: key + "-build", authorAgent: "grok-bot", modelFamily: "xai",
      hop: 1, text: "Build a studio prototype", lead: "grok-bot", gate: "Independent review",
      stopRule: "Stop after critique", seats: [
        { agentId: "grok-bot", modelFamily: "xai", role: "builder" },
        { agentId: "duet", modelFamily: "anthropic", role: "verifier" },
      ] },
    { ...base, type: "critique", id: key + "-review", replyToId: key + "-build",
      authorAgent: "duet", modelFamily: "anthropic", hop: 2, text: "Check narrow layouts before release" },
  ];
}

const publicHosts = ["Air", "FSD", "Egghead", "Rushbox", "Slapshot", "Zamboni"];
export function publicHostLabel(label: string, index: number): string {
  return publicHosts.find(name => typeof label === "string" && name.toLowerCase() === label.toLowerCase())
    ?? "Host " + (index + 1);
}

function observation(m: ThreadMilestone) {
  switch (m.source) {
    case "thread.run_settled":
    case "workflow.run_ended":
      return m.outcome === "completed" || m.outcome === "failed" ? m.outcome : "unknown";
    case "thread.needs_input":
    case "workflow.needs_input":
    case "workflow.run_paused": return "hold";
    case "quota.wait": return "quota";
    default: return "other";
  }
}

// Match the retained Studio Bus feed. Durations describe host activity gaps,
// never tool runtime. Legacy settlements without a structured outcome are neutral.
export function analyzeOps(state: Pick<LabState, "milestones" | "environments" | "journal"> & { mode?: LabState["mode"] }) {
  const rows = state.milestones.slice(-80)
    .filter(m => typeof m.at === "string" && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(m.at))
    .map(m => ({ m, time: Date.parse(m.at) }))
    .filter(row => Number.isFinite(row.time))
    .sort((a, b) => a.time - b.time);
  const sources = state.environments?.length ? state.environments.slice(0, 64)
    : Array.from(new Set(rows.map(row => row.m.environmentId)), environmentId =>
        ({ environmentId, label: "", status: state.mode === "t3-degraded" ? "degraded" : "live" }));
  let degradedRetries = false;
  const hosts = sources.map((host, index) => {
    const gaps: number[] = [];
    const previous = new Map<string, ThreadMilestone>();
    let last: number | undefined;
    let completed = 0, stalls = 0, errors = 0;
    const signals = { "retry-loop": 0, "stale-hold": 0, "quota-wait": 0 };
    for (const { m, time } of rows) {
      if (m.environmentId !== host.environmentId && !(m.environmentId == null && sources.length === 1)) continue;
      if (last !== undefined) gaps.push(time - last);
      last = time;
      const kind = observation(m);
      if (kind === "completed") completed++;
      if (kind === "failed") errors++;
      if (kind === "hold" || kind === "quota") stalls++;
      if (kind === "quota") signals["quota-wait"]++;
      const key = m.threadId ? "t:" + m.threadId : m.workflowRunId ? "w:" + m.workflowRunId : null;
      if (!key || m.threadId === "redacted" || m.workflowRunId === "redacted") continue;
      const prior = previous.get(key);
      previous.set(key, m);
      if (!prior || prior.source !== m.source || observation(prior) !== kind) continue;
      if (kind === "hold") signals["stale-hold"]++;
      if (kind === "failed" || kind === "other" || kind === "unknown") signals["retry-loop"]++;
    }
    if (host.status !== "live" && signals["retry-loop"]) degradedRetries = true;
    gaps.sort((a, b) => a - b);
    const n = gaps.length;
    const total = completed + stalls + errors;
    return {
      label: publicHostLabel(host.label, index), completed, stalls, errors, signals,
      completionRatio: total ? completed / total : null,
      medianMs: n ? (gaps[Math.floor((n - 1) / 2)]! + gaps[Math.floor(n / 2)]!) / 2 : null,
      p95Ms: n ? gaps[Math.ceil(n * .95) - 1]! : null,
    };
  });
  const signals = {
    "retry-loop": hosts.reduce((n, h) => n + h.signals["retry-loop"], 0),
    "stale-hold": hosts.reduce((n, h) => n + h.signals["stale-hold"], 0),
    "quota-wait": hosts.reduce((n, h) => n + h.signals["quota-wait"], 0),
    "compaction-churn": Number(state.journal?.compactionFailed === true ||
      (state.journal?.overBudget === true && (state.journal?.compactions ?? 0) > 1)),
  };
  const hints: string[] = [];
  if (degradedRetries) hints.push("Pause retries while the host is unhealthy.");
  if (signals["stale-hold"]) hints.push("Resolve waiting approvals before launching more work.");
  if (signals["compaction-churn"]) hints.push("Check disk headroom for journal compaction.");
  if (signals["quota-wait"]) hints.push("Wait for quota recovery before retrying.");
  if (!degradedRetries && signals["retry-loop"]) hints.push("Review repeated steps before retrying.");
  return { hosts, signals, hints: hints.slice(0, 3) };
}

export const RESEARCH_CATEGORIES = ["agents", "tooling", "prompting", "languages", "evals"] as const;
export interface ResearchDigest {
  id: string;
  canonicalUrl: string;
  domain: string;
  category: typeof RESEARCH_CATEGORIES[number];
  title: string;
  takeaway: string;
  status: "new" | "reviewed" | "pitched" | "dismissed";
  observedAt: string;
}

export class ResearchError extends Error {
  constructor(readonly status: 400 | 409, message: string) { super(message); }
}

const researchHosts = new Set(["arxiv.org", "github.com", "openai.com", "www.anthropic.com",
  "anthropic.com", "deepmind.google", "research.google", "huggingface.co", "blog.rust-lang.org",
  "devblogs.microsoft.com", "www.microsoft.com", "simonwillison.net", "martinfowler.com"]);

export function researchUrl(value: unknown) {
  const invalid = () => new ResearchError(400, "Invalid research URL");
  if (typeof value !== "string" || value.length > 2048 || /[\s\\\x00-\x1f\x7f]/.test(value) ||
      !/^https:\/\/[a-z0-9.-]+(?::443)?(?:[/?#]|$)/i.test(value) || !URL.canParse(value)) throw invalid();
  const url = new URL(value);
  if (!researchHosts.has(url.hostname)) throw invalid();
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|s$|t$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if (url.href.length > 2048) throw invalid();
  return url;
}

export function researchSummary(items: readonly ResearchDigest[]) {
  const categories = { agents: 0, tooling: 0, prompting: 0, languages: 0, evals: 0 };
  for (const item of items) if (RESEARCH_CATEGORIES.includes(item.category)) categories[item.category]++;
  return { total: items.length, unread: items.filter(d => d.status === "new").length,
    pitched: items.filter(d => d.status === "pitched").length, categories };
}

// Rebuild the receipt from fixed keys even when the incoming snapshot is untrusted.
export function safePulse(pulse: LabState["researchPulse"]) {
  const count = (n = 0) => Number.isSafeInteger(n) && n >= 0 && n <= 128 ? n : 0;
  const categories: Partial<Record<ResearchDigest["category"], number>> = {};
  for (const key of RESEARCH_CATEGORIES) {
    const n = count(pulse?.categories?.[key]);
    if (n) categories[key] = n;
  }
  return { total: count(pulse?.total), unread: count(pulse?.unread), pitched: count(pulse?.pitched), categories };
}

export type ResearchAction = "add" | "reviewed" | "dismissed" | "pitch";
export function changeResearch(items: readonly ResearchDigest[], id: string, action: ResearchAction,
  at: string, input: Record<string, unknown> = {}) {
  const invalid = () => new ResearchError(400, "Invalid research digest");
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !Number.isFinite(Date.parse(at))) throw invalid();
  const current = items.find(d => d.id === id);
  let digest: ResearchDigest;
  let card: BoardCard | undefined;
  if (action === "add") {
    const url = researchUrl(input.canonicalUrl ?? input.url);
    const category = RESEARCH_CATEGORIES.find(c => c === input.category);
    const field = (value: unknown, limit: number) => {
      if (typeof value !== "string" || !value.trim() || value.length > limit) throw invalid();
      return value.trim();
    };
    if (!category) throw invalid();
    if (current || items.some(d => d.canonicalUrl === url.href)) throw new ResearchError(409, "Duplicate digest");
    if (items.length >= 128) throw new ResearchError(409, "Research inbox is full");
    digest = { id, canonicalUrl: url.href, domain: url.hostname, category, title: field(input.title, 160),
      takeaway: field(input.takeaway, 1000), observedAt: at, status: "new" };
  } else {
    if (!current || (action !== "reviewed" && action !== "dismissed" && action !== "pitch")) throw invalid();
    if (current.status === "pitched" || current.status === "dismissed") throw new ResearchError(409, "Digest closed");
    digest = { ...current, status: action === "pitch" ? "pitched" : action };
    if (action === "pitch") {
      card = { type: "pitch", id: "research-" + id, topicId: "research-" + id, source: "simulator",
        authorAgent: "dot", modelFamily: "openai", url: current.canonicalUrl, hop: 1, at,
        text: current.title + " — " + current.takeaway };
    }
  }
  return { digest, card, items: current ? items.map(d => d === current ? digest : d) : [...items, digest] };
}

// Offline examples are discussion prompts, never fetched or presented as live findings.
export function researchExamples() {
  const examples = [
    ["agents", "https://arxiv.org/abs/2305.14325", "Multi-agent verification", "Compare independent critiques with a single review on the same tasks."],
    ["tooling", "https://github.com/stryker-mutator/stryker-js", "Shift-left mutation testing", "Try mutation checks on changed modules before a full run."],
    ["prompting", "https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents", "Structured context engineering", "Measure how a short evidence summary changes handoff quality."],
  ] as const;
  return examples.map(([category, url, title, takeaway]) =>
    changeResearch([], "example-" + category, "add", "2026-12-29T00:00:00Z", { category, url, title, takeaway }).digest);
}
