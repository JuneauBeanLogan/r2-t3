import {
  DEFAULT_FLEET,
  STATIONS,
  type Agent,
  type AgentKind,
  type AgentMessage,
  type Approval,
  type ApprovalResolution,
  type ComputerControlAction,
  type ComputerMode,
  type ComputerRig,
  type FleetNode,
  type LabState,
  type ModelFamily,
  type StationId,
  type StudioEvent,
  type ThreadMilestone,
} from "@r2-t3/shared";
import { nowIso } from "./ids.ts";

export class TransitionError extends Error {
  readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = "TransitionError";
  }
}

const MAX_FEED = 80;

const CONTROLS: Record<ComputerControlAction, {
  from: ComputerMode[];
  to: Exclude<ComputerMode, "idle">;
  speech: string;
  label: string;
}> = {
  pause: { from: ["running"], to: "paused", label: "pause", speech: "Paused." },
  resume: { from: ["paused"], to: "running", label: "resume", speech: "Resuming." },
  takeover: { from: ["running", "paused"], to: "taken-over", label: "take over", speech: "You have the machine." },
  handback: { from: ["taken-over"], to: "running", label: "hand back", speech: "Handed back. Resuming." },
};

export function defaultFamily(kind: AgentKind): ModelFamily {
  switch (kind) {
    case "grok-bot":
      return "xai";
    case "duet":
      return "anthropic";
    case "slack-bridge":
      return "squad";
    default:
      return "studio";
  }
}

function emptyComputer(stationId: StationId): ComputerRig {
  return {
    stationId,
    occupantId: null,
    mode: "idle",
    frame: null,
    lastNudge: null,
    updatedAt: nowIso(),
  };
}

function held(mode: Agent["status"] | ComputerMode): boolean {
  return mode === "paused" || mode === "taken-over";
}

function older(at: string, previous: string): boolean {
  return Date.parse(at) < Date.parse(previous);
}

export class LabStore {
  readonly agents = new Map<string, Agent>();
  readonly messages: AgentMessage[] = [];
  readonly milestones: ThreadMilestone[] = [];
  readonly approvals = new Map<string, Approval>();
  readonly computers = new Map<StationId, ComputerRig>();
  readonly fleet: FleetNode[];
  private readonly earlyResolutions = new Map<string, { status: ApprovalResolution; resolvedAt: string }>();
  private readonly inferredResolutions = new Set<string>();
  private readonly endedWorkflows = new Map<string, string>();
  private readonly workflowPauses = new Map<string, { paused: boolean; at: string }>();
  private readonly listedAt = new Map<string, string>();
  private readonly hiddenThreads = new Set<string>();
  private readonly openedAt = nowIso();
  private lastEventAt?: string;

  constructor(public mode: LabState["mode"] = "simulator") {
    this.fleet = mode === "simulator" ? structuredClone(DEFAULT_FLEET) : [];
    if (mode === "simulator") this.computers.set("computer-rig", emptyComputer("computer-rig"));
  }

  // Persist the reducer, not its public projection. Hidden threads, early
  // answers and inferred decisions all influence subsequent transitions.
  image(limit: number, cutoff: number) {
    const recent = (at: string) => limit > 0 && Date.parse(at) >= cutoff;
    const closed = new Set([...this.approvals.values()]
      .filter(a => a.resolvedAt && recent(a.resolvedAt)).slice(-limit).map(a => a.id));
    const approvals = [...this.approvals].filter(([id, a]) => a.status === "pending" || closed.has(id));
    const pinned = new Set(approvals.map(([, a]) => a.agentId));
    const archived = new Set([...this.hiddenThreads].slice(-limit));
    const ended = new Map([...this.endedWorkflows].filter(([, at]) => recent(at)).slice(-limit));
    const agents = [...this.agents].filter(([id, a]) => {
      if (pinned.has(id)) return true;
      if (this.hiddenThreads.has(id)) return archived.has(id) && recent(a.updatedAt);
      return !this.endedWorkflows.has(id) || ended.has(id);
    });
    const kept = new Set(agents.map(([id]) => id));
    return {
      agents, approvals, computers: [...this.computers], fleet: this.fleet,
      messages: this.messages.filter(m => recent(m.at)).slice(-limit),
      milestones: this.milestones.filter(m => recent(m.at)).slice(-limit),
      earlyResolutions: [...this.earlyResolutions].filter(([, a]) => recent(a.resolvedAt)).slice(-limit),
      inferredResolutions: [...this.inferredResolutions].filter(id => closed.has(id)),
      endedWorkflows: [...this.endedWorkflows].filter(([id]) => ended.has(id) || pinned.has(id)),
      workflowPauses: [...this.workflowPauses].filter(([id]) => kept.has(id)),
      listedAt: [...this.listedAt].filter(([id]) => kept.has(id)),
      hiddenThreads: [...this.hiddenThreads].filter(id => kept.has(id)),
      lastEventAt: this.lastEventAt,
    };
  }

  restore(image: ReturnType<LabStore["image"]>) {
    function replace<K, V>(map: Map<K, V>, entries: [K, V][]) {
      map.clear();
      for (const [key, value] of entries) map.set(key, value);
    }
    replace(this.agents, image.agents);
    replace(this.approvals, image.approvals);
    replace(this.computers, image.computers);
    replace(this.earlyResolutions, image.earlyResolutions);
    replace(this.endedWorkflows, image.endedWorkflows);
    replace(this.workflowPauses, image.workflowPauses);
    replace(this.listedAt, image.listedAt);
    this.hiddenThreads.clear();
    for (const id of image.hiddenThreads) this.hiddenThreads.add(id);
    this.inferredResolutions.clear();
    for (const id of image.inferredResolutions) this.inferredResolutions.add(id);
    this.messages.splice(0, this.messages.length, ...image.messages);
    this.milestones.splice(0, this.milestones.length, ...image.milestones);
    if (this.fleet !== image.fleet) this.fleet.splice(0, this.fleet.length, ...image.fleet);
    this.lastEventAt = image.lastEventAt;
  }

  get updatedAt(): string {
    return this.lastEventAt ?? this.openedAt;
  }

  // Retain the journal projection so an unarchived, byte-identical snapshot
  // can reappear without defeating event-ID deduplication.
  visibilityChanges(rows: ReadonlyMap<string, StudioEvent<"agent.state">>, complete: boolean, environmentId?: string) {
    const show = [...rows.keys()].filter((id) => this.hiddenThreads.has(id));
    const hide: string[] = [];
    // T3 deliberately excludes side chats and workflow steps from its list.
    // A thread known only from milestones cannot be inferred to be archived.
    if (complete) {
      for (const id of this.listedAt.keys()) {
        if (this.agents.get(id)?.environmentId !== environmentId) continue;
        if (!rows.has(id) && !this.hiddenThreads.has(id)) {
          hide.push(id);
        }
      }
    }
    return show.length || hide.length ? { show, hide } : undefined;
  }

  applyVisibility({ show, hide }: { show: unknown; hide: unknown }): void {
    const listed = (id: string) => this.listedAt.has(id);
    if (!Array.isArray(show) || !Array.isArray(hide) || !show.every(listed) || !hide.every(listed)) {
      throw new TransitionError("invalid T3 visibility change");
    }
    for (const id of show) this.hiddenThreads.delete(id);
    for (const id of hide) this.hiddenThreads.add(id);
  }

  snapshot(): LabState {
    const approvals = [...this.approvals.values()].filter((approval) => !this.hiddenThreads.has(approval.agentId));
    const pending = new Map(approvals.filter((approval) => approval.status === "pending")
      .map((approval) => [approval.agentId, approval.title]));
    const agents = [...this.agents.values()].filter((agent) => !this.hiddenThreads.has(agent.id));
    return structuredClone({
      mode: this.mode,
      stations: STATIONS,
      agents: agents.map((agent) => this.workflowView(agent, pending.get(agent.id))),
      messages: this.messages,
      milestones: this.milestones,
      approvals,
      computers: [...this.computers.values()],
      fleet: this.fleet,
      updatedAt: this.updatedAt,
    });
  }

  // A workflow can accept answers while paused, and can have several open
  // questions. Keep those facts independent of the latest event's status.
  private workflowView(agent: Agent, question?: string): Agent {
    if (agent.kind !== "t3-thread" || agent.threadId || this.endedWorkflows.has(agent.id)) return agent;
    if (this.workflowPauses.get(agent.id)?.paused) {
      return { ...agent, status: "paused", stationId: "code-bench", task: "Workflow paused", speech: "Workflow paused" };
    }
    if (question) return { ...agent, status: "waiting", stationId: "review-desk", task: question, speech: question };
    return agent;
  }

  private validate(event: StudioEvent): void {
    if (this.mode !== "simulator" && event.source === "simulator") {
      throw new TransitionError("cannot publish simulated events to a T3 bus");
    }
    if (event.type === "computer.control") {
      const { action, stationId, agentId } = event.payload;
      const rig = this.computers.get(stationId);
      const control = CONTROLS[action];
      if (!rig || !control.from.includes(rig.mode)) {
        throw new TransitionError(`cannot ${control.label} from ${rig?.mode ?? "idle"}`);
      }
      if (agentId !== undefined && agentId !== rig.occupantId) {
        throw new TransitionError("agent is not the computer occupant");
      }
    }
    if (event.type === "agent.message" && event.payload.nudge) {
      if (event.source !== "studio-bus") throw new TransitionError("only operators can nudge");
      if (!this.agents.has(event.payload.agentId)) throw new TransitionError("unknown agent");
    }
    if (this.mode !== "simulator" && event.source !== "t3-adapter") {
      const p = event.payload;
      const agentId = event.type === "approval.resolved"
        ? this.approvals.get(event.payload.approvalId)?.agentId
        : event.type === "computer.control"
          ? this.computers.get(event.payload.stationId)?.occupantId
          : "agentId" in p ? p.agentId : null;
      if (
        (event.type === "agent.state" && event.payload.kind === "t3-thread") ||
        (agentId && this.agents.get(agentId)?.kind === "t3-thread")
      ) {
        throw new TransitionError("T3 threads are read-only");
      }
    }
  }

  apply(event: StudioEvent, beforeApply?: () => void): void {
    this.validate(event);
    beforeApply?.();
    if (!this.lastEventAt) {
      const rig = this.computers.get("computer-rig");
      if (rig) rig.updatedAt = event.at;
    }
    if (!this.lastEventAt || !older(event.at, this.lastEventAt)) this.lastEventAt = event.at;
    switch (event.type) {
      case "agent.state":
        this.applyAgent(event);
        break;
      case "agent.message": {
        const p = event.payload;
        this.messages.push({
          id: event.id,
          agentId: p.agentId,
          from: p.from,
          text: p.text,
          at: event.at,
        });
        if (this.messages.length > MAX_FEED) this.messages.shift();
        const agent = this.agents.get(p.agentId);
        if (!agent || older(event.at, agent.updatedAt)) break;
        if (p.nudge) {
          agent.task = p.nudge.text;
          agent.speech = p.nudge.text;
          if (!held(agent.status) && agent.status !== "waiting") agent.status = "working";
          const rig = agent.computerStationId && this.computers.get(agent.computerStationId);
          if (rig && rig.occupantId === agent.id) {
            rig.lastNudge = p.nudge.text;
            rig.updatedAt = event.at;
          }
        } else if (!held(agent.status)) {
          agent.speech = p.text;
          if (agent.status === "idle") agent.status = "talking";
        }
        agent.updatedAt = event.at;
        break;
      }
      case "thread.milestone": {
        this.milestones.push({ id: event.id, ...event.payload, at: event.at });
        if (this.milestones.length > MAX_FEED) this.milestones.shift();
        const { source, workflowRunId } = event.payload;
        if (event.source === "t3-adapter" && workflowRunId &&
            (source === "workflow.run_paused" || source === "workflow.run_resumed")) {
          const previous = this.workflowPauses.get(workflowRunId);
          if (!this.endedWorkflows.has(workflowRunId) && (!previous || !older(event.at, previous.at))) {
            this.workflowPauses.set(workflowRunId, { paused: source === "workflow.run_paused", at: event.at });
          }
        }
        if (event.source === "t3-adapter" && source === "workflow.run_ended" && workflowRunId) {
          // A cursor gap can drop the individual workflow.input_resolved.
          this.endedWorkflows.set(workflowRunId, event.at);
          this.workflowPauses.delete(workflowRunId);
          for (const approval of this.approvals.values()) {
            if (approval.agentId === workflowRunId && approval.status === "pending" && !older(event.at, approval.requestedAt)) {
              approval.status = "cancelled";
              approval.resolvedAt = event.at;
              this.inferredResolutions.add(approval.id);
            }
          }
        }
        break;
      }
      case "approval.requested": {
        const { approvalId, ...request } = event.payload;
        if (this.approvals.has(approvalId)) break;
        const agent = this.agents.get(request.agentId);
        let closed = this.earlyResolutions.get(approvalId);
        this.earlyResolutions.delete(approvalId);
        if (!closed && event.source === "t3-adapter") {
          const ended = this.endedWorkflows.get(request.agentId);
          const listed = this.listedAt.get(request.agentId);
          if (ended && !older(ended, event.at)) {
            closed = { status: "cancelled", resolvedAt: ended };
          } else if (listed && older(event.at, listed) && agent?.updatedAt === listed && agent.status !== "waiting") {
            closed = { status: "neutral", resolvedAt: listed };
          }
          if (closed) this.inferredResolutions.add(approvalId);
        }
        this.approvals.set(approvalId, {
          id: approvalId,
          ...request,
          status: closed?.status ?? "pending",
          requestedAt: event.at,
          resolvedAt: closed?.resolvedAt ?? null,
        });
        if (event.source !== "t3-adapter" && !closed && agent && !held(agent.status) && !older(event.at, agent.updatedAt)) {
          agent.status = "waiting";
          agent.speech = request.title;
          agent.updatedAt = event.at;
        }
        break;
      }
      case "approval.resolved":
        this.applyResolution(event);
        break;
      case "computer.frame": {
        const p = event.payload;
        const rig = this.computers.get(p.stationId) ?? emptyComputer(p.stationId);
        if (rig.frame && older(event.at, rig.frame.capturedAt)) break;
        rig.frame = { ...p, lines: [...p.lines], capturedAt: event.at };
        rig.updatedAt = event.at;
        this.computers.set(p.stationId, rig);
        break;
      }
      case "computer.control": {
        const { action, stationId } = event.payload;
        const rig = this.computers.get(stationId)!;
        const control = CONTROLS[action];
        rig.mode = control.to;
        rig.updatedAt = event.at;
        const agent = rig.occupantId && this.agents.get(rig.occupantId);
        if (agent) {
          const pending = control.to === "running" && this.pendingFor(agent.id);
          agent.status = control.to === "running" ? (pending ? "waiting" : "working") : control.to;
          agent.speech = pending ? pending.title : control.speech;
          agent.updatedAt = event.at;
        }
        break;
      }
      case "fleet.rebalanced": {
        const { fromNodeId, nodeId, loads } = event.payload;
        const source = this.fleet.find((node) => node.id === fromNodeId);
        const target = this.fleet.find((node) => node.id === nodeId);
        if (source && target && source !== target && source.worktrees.length > 1 && (loads[source.id] ?? source.load) < source.load) {
          target.worktrees.push(source.worktrees.pop()!);
        }
        for (const node of this.fleet) {
          const load = loads[node.id];
          if (load === undefined) continue;
          node.load = load;
          node.cpuHeadroom = 100 - load;
        }
        break;
      }
    }
  }

  private applyAgent({ payload: p, at, source }: StudioEvent<"agent.state">): void {
    const prev = this.agents.get(p.agentId);
    if (source === "t3-adapter") {
      // An answer and the end of a workflow can share one timestamp.
      // A delayed answer must not make a finished run look active again.
      if (!p.threadId && p.status !== "idle" && this.endedWorkflows.has(p.agentId)) return;
      // A webhook may report a resolution before a same-instant opening.
      if (p.approvalId && (this.earlyResolutions.has(p.approvalId) ||
          (this.approvals.get(p.approvalId)?.status ?? "pending") !== "pending")) return;
      const listed = this.listedAt.get(p.agentId);
      // A turn may settle while the thread still has background work. Prefer
      // the full thread list to a same-instant, less specific milestone.
      if (p.snapshot) {
        if (listed && older(at, listed)) return;
        this.listedAt.set(p.agentId, at);
        // A milestone can be newer than the latest model observation. Keep
        // its status, but allow the list to update the model or enrich a
        // same-time row replayed from a journal that only stored the family.
        if (prev && older(at, prev.updatedAt)) {
          if (!listed || older(listed, at) || !prev.modelLine) {
            prev.modelFamily = p.modelFamily ?? defaultFamily(p.kind);
            if (p.modelLine) prev.modelLine = p.modelLine;
            else delete prev.modelLine;
          }
          return;
        }
      } else if (listed && !older(listed, at)) {
        return;
      }
    }
    if (prev && older(at, prev.updatedAt)) return;
    const oldRig = prev?.computerStationId && this.computers.get(prev.computerStationId);
    if (oldRig && oldRig.occupantId === p.agentId && held(oldRig.mode)) return;

    // Milestones carry no model selection. A new list can explicitly
    // replace a known model with a custom or unrecognized one.
    const priorModel = p.snapshot ? undefined : prev;
    const modelLine = p.modelLine ?? priorModel?.modelLine;
    const next: Agent = {
      id: p.agentId,
      ...(p.environmentId && { environmentId: p.environmentId }),
      kind: p.kind,
      modelFamily: p.modelFamily ?? priorModel?.modelFamily ?? defaultFamily(p.kind),
      ...(modelLine ? { modelLine } : {}),
      name: p.name ?? prev?.name ?? p.agentId,
      role: p.role ?? prev?.role ?? p.kind,
      stationId: p.stationId,
      status: p.status,
      task: p.task ?? prev?.task ?? "",
      speech: p.speech === undefined ? (prev?.speech ?? null) : p.speech,
      threadId: p.threadId === undefined ? (prev?.threadId ?? null) : p.threadId,
      computerStationId:
        p.computerStationId === undefined ? (prev?.computerStationId ?? null) : p.computerStationId,
      updatedAt: at,
    };
    this.agents.set(p.agentId, next);
    if (oldRig && oldRig.occupantId === p.agentId && oldRig.stationId !== next.computerStationId) {
      this.computers.set(oldRig.stationId, { ...emptyComputer(oldRig.stationId), updatedAt: at });
    }
    if (!next.computerStationId) return;
    const rig = this.computers.get(next.computerStationId) ?? emptyComputer(next.computerStationId);
    const current = rig.occupantId ? this.agents.get(rig.occupantId) : undefined;
    if (current && current.id !== next.id) {
      if (held(rig.mode) || (current.kind === "grok-bot" && next.kind !== "grok-bot")) {
        next.computerStationId = null;
        return;
      }
      current.computerStationId = null;
      rig.lastNudge = null;
      rig.frame = null;
    }
    rig.occupantId = next.id;
    if (rig.mode === "idle") rig.mode = "running";
    rig.updatedAt = at;
    this.computers.set(next.computerStationId, rig);
  }

  private pendingFor(agentId: string): Approval | undefined {
    for (const approval of this.approvals.values()) {
      if (approval.agentId === agentId && approval.status === "pending") return approval;
    }
  }

  private applyResolution({ payload: p, at, source }: StudioEvent<"approval.resolved">): void {
    const approval = this.approvals.get(p.approvalId);
    if (!approval) {
      // The webhook and poll cursors can deliver the same pair in either order.
      if (source === "t3-adapter" && !this.earlyResolutions.has(p.approvalId)) {
        this.earlyResolutions.set(p.approvalId, { status: p.resolution, resolvedAt: at });
      }
      return;
    }
    // A list or run end can get ahead of the input_resolved stream. Only
    // the matching T3 milestone may refine that provisional outcome and time.
    if (approval.status !== "pending") {
      if (source !== "t3-adapter" || !this.inferredResolutions.delete(p.approvalId)) return;
    } else if (source === "t3-adapter" && p.actor === "t3-list") {
      this.inferredResolutions.add(p.approvalId);
    }
    approval.status = p.resolution;
    approval.resolvedAt = at;
    // The adapter reports the authoritative thread state separately.
    if (source === "t3-adapter") return;
    const agent = this.agents.get(approval.agentId);
    if (!agent || held(agent.status) || older(at, agent.updatedAt)) return;
    const pending = this.pendingFor(agent.id);
    if (pending) {
      agent.status = "waiting";
      agent.speech = pending.title;
    } else {
      agent.status = p.resolution === "approved" ? "working" : p.resolution === "denied" ? "blocked" : "idle";
      agent.speech = p.resolution === "approved"
        ? "Approved. Continuing."
        : p.resolution === "denied" ? "Denied. Holding." : `Resolved as ${p.resolution}.`;
    }
    agent.updatedAt = at;
  }
}
