import type { AgentKind, ModelFamily, StationId } from "@r2-t3/shared";
import type { StudioBus } from "./bus.ts";

interface CastMember {
  id: string;
  kind: AgentKind;
  modelFamily: ModelFamily;
  name: string;
  role: string;
  stationId: StationId;
  computerStationId: StationId | null;
}

const CAST: CastMember[] = [
  {
    id: "grok-bot",
    kind: "grok-bot",
    modelFamily: "xai",
    name: "Grok Bot",
    role: "Computer-use operator",
    stationId: "computer-rig",
    computerStationId: "computer-rig",
  },
  {
    id: "dot",
    kind: "dot",
    modelFamily: "studio",
    name: "Dot",
    role: "Review",
    stationId: "review-desk",
    computerStationId: null,
  },
  {
    id: "muse",
    kind: "muse",
    modelFamily: "studio",
    name: "Muse",
    role: "Drafting",
    stationId: "code-bench",
    computerStationId: null,
  },
  {
    id: "duet",
    kind: "duet",
    modelFamily: "anthropic",
    name: "Duet",
    role: "Claude editorial",
    stationId: "review-desk",
    computerStationId: null,
  },
  {
    id: "skydive",
    kind: "skydive",
    modelFamily: "studio",
    name: "Skydive",
    role: "Rig specialist",
    stationId: "build-bay",
    computerStationId: null,
  },
  {
    id: "t3-forge",
    kind: "t3-thread",
    modelFamily: "openai",
    name: "Forge",
    role: "T3 · Codex",
    stationId: "code-bench",
    computerStationId: null,
  },
  {
    id: "t3-lumen",
    kind: "t3-thread",
    modelFamily: "google",
    name: "Lumen",
    role: "T3 · Gemini",
    stationId: "build-bay",
    computerStationId: null,
  },
  {
    id: "slack-radio",
    kind: "slack-bridge",
    modelFamily: "squad",
    name: "Slack Radio",
    role: "Squad bridge",
    stationId: "slack-radio",
    computerStationId: null,
  },
];

const WALKS: Array<{ agentId: string; stationId: StationId; task: string; speech: string }> = [
  { agentId: "muse", stationId: "review-desk", task: "Handing Dot the draft", speech: "Draft is on the desk." },
  { agentId: "dot", stationId: "code-bench", task: "Marking the patch", speech: "Two nits, one real bug." },
  { agentId: "duet", stationId: "code-bench", task: "Line-editing the draft", speech: "Tighten the opening." },
  { agentId: "skydive", stationId: "computer-rig", task: "Watching the rig", speech: "Grok, I have the peek." },
  { agentId: "t3-forge", stationId: "build-bay", task: "Running the suite", speech: "Tests next." },
  { agentId: "t3-lumen", stationId: "review-desk", task: "Scanning the diff", speech: "Gemini pass on the types." },
  { agentId: "slack-radio", stationId: "review-desk", task: "Relaying squad notes", speech: "Squad asked for a demo." },
  { agentId: "muse", stationId: "code-bench", task: "Revising the patch", speech: "Rewriting the store." },
  { agentId: "dot", stationId: "review-desk", task: "Second pass", speech: "Looks shippable." },
  { agentId: "duet", stationId: "review-desk", task: "Editorial pass", speech: "Voice is consistent." },
  { agentId: "t3-forge", stationId: "code-bench", task: "Settling the thread", speech: "Turn complete." },
  { agentId: "t3-lumen", stationId: "build-bay", task: "Watching the build", speech: "Lumen is green." },
  { agentId: "skydive", stationId: "build-bay", task: "Watching the build", speech: "Bay is green." },
  { agentId: "grok-bot", stationId: "computer-rig", task: "Driving the browser", speech: "Need a login step." },
];

const FRAMES = [
  {
    kind: "terminal" as const,
    title: "forge@r2-t3 — pnpm test",
    lines: [
      "$ pnpm test",
      "studio-bus  normalizeEvent  ok",
      "studio-bus  approval transitions  ok",
      "t3-adapter  maps thread.run_settled  ok",
      "waiting on computer-control approval…",
    ],
  },
  {
    kind: "browser" as const,
    title: "Living Lab — session",
    lines: [
      "GET /settings/sharing",
      "Sign-in wall: pairing code required",
      "Agent paused for human 2FA",
      "Approval: click Authorize device",
    ],
  },
];

export class Simulator {
  private timer: NodeJS.Timeout | null = null;
  private burstTimers: NodeJS.Timeout[] = [];
  private step = 0;
  private approvalSeq = 0;
  private stopped = false;
  private bursting = false;

  constructor(private readonly bus: StudioBus) {}

  start(): void {
    this.stopped = false;
    this.seed();
    this.timer = setInterval(() => this.tick(), 2800);
  }

  stop(): void {
    this.stopped = true;
    this.bursting = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const timer of this.burstTimers) clearTimeout(timer);
    this.burstTimers = [];
  }

  burst(): { ok: true; durationMs: number } {
    if (this.bursting) return { ok: true, durationMs: 15_000 };
    this.bursting = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const approval of this.bus.store.approvals.values()) {
      if (approval.status === "pending") {
        this.bus.publish({
          type: "approval.resolved",
          source: "simulator",
          payload: { approvalId: approval.id, decision: "deny", actor: "simulator" },
        });
      }
    }

    const cue = (
      delay: number,
      agentId: string,
      stationId: StationId,
      task: string,
      speech: string,
    ) => {
      this.burstTimers.push(
        setTimeout(() => {
          const agent = this.bus.store.agents.get(agentId);
          if (!agent) return;
          this.bus.publish({
            type: "agent.state",
            source: "simulator",
            payload: {
              agentId,
              kind: agent.kind,
              modelFamily: agent.modelFamily,
              stationId,
              status: "working",
              task,
              speech,
              computerStationId: agentId === "grok-bot" ? "computer-rig" : agent.computerStationId,
            },
          });
          this.bus.publish({
            type: "agent.message",
            source: "simulator",
            payload: { agentId, from: agent.name, text: speech },
          });
        }, delay),
      );
    };

    cue(0, "duet", "review-desk", "Claude editorial pass", "Claude pass starting.");
    cue(1800, "muse", "code-bench", "Warming the draft", "Draft is warm.");
    cue(3600, "dot", "review-desk", "Marking nits", "I'll mark the nits.");
    cue(5400, "grok-bot", "computer-rig", "Driving the sharing page", "Need a human on the rig.");
    cue(7200, "duet", "code-bench", "Handoff", "Handoff to Grok.");
    cue(9000, "muse", "review-desk", "Reading Dot's marks", "Marks received.");
    cue(10800, "skydive", "computer-rig", "Holding the peek", "Approval on the rig.");

    this.burstTimers.push(
      setTimeout(() => {
        this.bus.publish({
          type: "computer.frame",
          source: "simulator",
          payload: {
            stationId: "computer-rig",
            kind: "browser",
            title: "Living Lab — pairing",
            lines: [
              "GET /settings/sharing",
              "Pairing code waiting",
              "Grok Bot holds the peek",
              "Approval: click Authorize device",
            ],
          },
        });
        this.approvalSeq += 1;
        this.bus.publish({
          type: "approval.requested",
          source: "simulator",
          payload: {
            approvalId: `appr_burst_${this.approvalSeq}`,
            agentId: "grok-bot",
            stationId: "computer-rig",
            title: "Authorize device on the sharing page",
            detail: "Demo Burst: Grok Bot needs a human to approve the pairing click.",
            command: "click #authorize-device",
          },
        });
      }, 11_000),
    );

    this.burstTimers.push(
      setTimeout(() => {
        this.bursting = false;
        this.burstTimers = [];
        if (!this.stopped) this.timer = setInterval(() => this.tick(), 2800);
      }, 15_000),
    );

    return { ok: true, durationMs: 15_000 };
  }

  private seed(): void {
    for (const member of CAST) {
      this.bus.publish({
        type: "agent.state",
        source: "simulator",
        payload: {
          agentId: member.id,
          kind: member.kind,
          modelFamily: member.modelFamily,
          name: member.name,
          role: member.role,
          stationId: member.stationId,
          status: member.computerStationId ? "working" : "idle",
          task: member.computerStationId ? "On the rig" : "Standing by",
          speech: null,
          threadId: member.kind === "t3-thread" ? "thread:forge" : null,
          computerStationId: member.computerStationId,
        },
      });
    }
    this.bus.publish({
      type: "computer.frame",
      source: "simulator",
      payload: {
        stationId: "computer-rig",
        ...FRAMES[0],
      },
    });
    this.bus.publish({
      type: "agent.message",
      source: "simulator",
      payload: {
        agentId: "slack-radio",
        from: "Slack Radio",
        text: "Floor is live. Simulator mode.",
      },
    });
  }

  private tick(): void {
    if (this.stopped || this.bursting) return;
    const walk = WALKS[this.step % WALKS.length]!;
    const agent = this.bus.store.agents.get(walk.agentId);
    if (agent && agent.status !== "paused" && agent.status !== "taken-over" && agent.status !== "waiting") {
      this.bus.publish({
        type: "agent.state",
        source: "simulator",
        payload: {
          agentId: walk.agentId,
          kind: agent.kind,
          modelFamily: agent.modelFamily,
          stationId: walk.stationId,
          status: "working",
          task: walk.task,
          speech: walk.speech,
        },
      });
      this.bus.publish({
        type: "agent.message",
        source: "simulator",
        payload: { agentId: walk.agentId, from: agent.name, text: walk.speech },
      });
    }

    const frame = FRAMES[this.step % FRAMES.length]!;
    this.bus.publish({
      type: "computer.frame",
      source: "simulator",
      payload: { stationId: "computer-rig", ...frame },
    });

    if (this.step > 0 && this.step % 4 === 0) {
      this.bus.publish({
        type: "thread.milestone",
        source: "simulator",
        payload: {
          source: "thread.run_settled",
          threadId: "thread:forge",
          projectId: "project:r2-t3",
          workflowRunId: null,
          title: "Forge settled a turn",
          detail: "outcome=completed",
        },
      });
    }

    const pending = [...this.bus.store.approvals.values()].some((a) => a.status === "pending");
    const grok = this.bus.store.agents.get("grok-bot");
    if (!pending && grok && grok.status !== "paused" && grok.status !== "taken-over" && this.step > 0 && this.step % 5 === 0) {
      this.approvalSeq += 1;
      this.bus.publish({
        type: "approval.requested",
        source: "simulator",
        payload: {
          approvalId: `appr_sim_${this.approvalSeq}`,
          agentId: "grok-bot",
          stationId: "computer-rig",
          title: "Authorize device on the sharing page",
          detail: "Sensitive click: the rig wants to confirm a pairing code.",
          command: "click #authorize-device",
        },
      });
    }

    this.step += 1;
  }
}
