import type { Agent, AgentKind, ModelFamily, StationId } from "@r2-t3/shared";
import { TransitionError, type StudioBus } from "./bus.ts";
import { newId } from "./ids.ts";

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
    role: "Aerospace · launch checklist",
    stationId: "computer-rig",
    computerStationId: "computer-rig",
  },
  {
    id: "dot",
    kind: "dot",
    modelFamily: "studio",
    name: "Dot",
    role: "Bus coordinator · razor grid",
    stationId: "review-desk",
    computerStationId: null,
  },
  {
    id: "muse",
    kind: "muse",
    modelFamily: "studio",
    name: "Muse",
    role: "Social gremlin · infinite scroll",
    stationId: "code-bench",
    computerStationId: null,
  },
  {
    id: "duet",
    kind: "duet",
    modelFamily: "anthropic",
    name: "Duet",
    role: "Claude poet · quiet refactor",
    stationId: "review-desk",
    computerStationId: null,
  },
  {
    id: "astra",
    kind: "astra",
    modelFamily: "studio",
    name: "Astra",
    role: "Chalkboard · quantum notes",
    stationId: "build-bay",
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
    id: "t3-neon",
    kind: "t3-thread",
    modelFamily: "google",
    name: "Neon",
    role: "T3 · Gemini wunderkind",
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
  { agentId: "grok-bot", stationId: "computer-rig", task: "Welding the chassis seam", speech: "Weld temp nominal. Checklist item four." },
  { agentId: "duet", stationId: "code-bench", task: "Refactoring a stanza", speech: "Tabs settle / the function learns to breathe / ship the quiet patch." },
  { agentId: "astra", stationId: "review-desk", task: "Chalking a proof", speech: "If ψ holds, the diff is unitary." },
  { agentId: "muse", stationId: "slack-radio", task: "Farming a double-tap", speech: "Wait—scroll back. That photo slaps." },
  { agentId: "dot", stationId: "review-desk", task: "Squaring the bus", speech: "Queue aligned. No jitter on the bus." },
  { agentId: "t3-neon", stationId: "code-bench", task: "Building the inexplicable", speech: "Don't ask. The checks all passed." },
  { agentId: "t3-forge", stationId: "build-bay", task: "Running the suite", speech: "Codex: tests next." },
  { agentId: "skydive", stationId: "computer-rig", task: "Watching the rig", speech: "Grok, I have the peek." },
  { agentId: "slack-radio", stationId: "review-desk", task: "Relaying squad notes", speech: "Squad wants the iPhone demo." },
  { agentId: "duet", stationId: "review-desk", task: "Editorial pass", speech: "Ochre dusk / a semicolon finds home / the line holds still." },
  { agentId: "astra", stationId: "build-bay", task: "Orbiting the build", speech: "Eigenvalue green. Chalk dust optional." },
  { agentId: "muse", stationId: "code-bench", task: "Sitting on compute", speech: "I have forty GPUs and one idea: post it." },
  { agentId: "dot", stationId: "code-bench", task: "Locking the handoff", speech: "Handoff vector clean." },
  { agentId: "t3-neon", stationId: "build-bay", task: "Passing every check", speech: "What is it building? Yes." },
  { agentId: "grok-bot", stationId: "computer-rig", task: "Running launch checklist", speech: "Range is green. Need a human on 2FA." },
];

const FRAMES = [
  {
    kind: "terminal" as const,
    title: "grok@range — launch checklist",
    lines: [
      "$ checklist --stage weld",
      "chassis seam .......... OK",
      "telemetry lock ........ OK",
      "range safety .......... HOLD for human",
      "awaiting computer-control approval…",
    ],
  },
  {
    kind: "browser" as const,
    title: "Living Lab — pairing",
    lines: [
      "GET /settings/sharing",
      "Sign-in wall: pairing code required",
      "Agent paused for human 2FA",
      "Approval: click Authorize device",
    ],
  },
];

function canAdvance(agent: Agent | undefined): boolean {
  return agent?.status === "idle" || agent?.status === "working" || agent?.status === "talking";
}

export class Simulator {
  private timer: NodeJS.Timeout | null = null;
  private burstTimers: NodeJS.Timeout[] = [];
  private step = 0;
  private stopped = false;
  private bursting = false;

  constructor(private readonly bus: StudioBus) {}

  start(): void {
    if (this.bus.store.mode !== "simulator") throw new TransitionError("simulator requires a demo bus");
    if (this.timer || this.bursting) return;
    this.stopped = false;
    this.seed();
    this.timer = setInterval(() => this.tick(), 9000);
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
    if (this.bus.store.mode !== "simulator") throw new TransitionError("demo burst is simulator-only");
    if (this.bursting) return { ok: true, durationMs: 15_000 };
    this.bursting = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const approval of this.bus.store.approvals.values()) {
      if (
        approval.status === "pending" &&
        approval.agentId === "grok-bot" &&
        /^appr_(sim|burst|chain)_/.test(approval.id)
      ) {
        this.bus.publish({
          type: "approval.resolved",
          source: "simulator",
          payload: { approvalId: approval.id, decision: "deny", resolution: "cancelled", actor: "simulator" },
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
          if (!agent || (!canAdvance(agent) && agent.status !== "blocked")) return;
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

    cue(0, "grok-bot", "computer-rig", "Launch checklist", "Checklist: chassis weld complete.");
    cue(1400, "duet", "review-desk", "Dropping a haiku", "Warm clay feet / a haiku compiles clean / nobody asked.");
    cue(2800, "astra", "build-bay", "Chalk orbit", "ψ on the board. Orbit locked.");
    cue(4200, "t3-neon", "code-bench", "Inexplicable build", "Wait, what is it building?");
    cue(5600, "muse", "slack-radio", "Scroll bait", "Double-tap. Trust me. Also I need more GPUs.");
    cue(7000, "dot", "review-desk", "Bus lock", "Handoff chain tight. Dot has the bus.");
    cue(8400, "duet", "code-bench", "Handoff to Grok", "Poet to pad. Your weld, Grok.");
    cue(9800, "astra", "review-desk", "Handoff to Neon", "Neon, the eigenvalue is yours.");
    cue(11200, "grok-bot", "computer-rig", "Holding for approval", "Range hold. Human on the rig.");

    this.burstTimers.push(
      setTimeout(() => {
        if (!canAdvance(this.bus.store.agents.get("grok-bot"))) return;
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
        this.bus.publish({
          type: "approval.requested",
          source: "simulator",
          payload: {
            approvalId: newId("appr_burst"),
            agentId: "grok-bot",
            stationId: "computer-rig",
            title: "Authorize device on the sharing page",
            detail: "Demo Burst: Grok Bot needs a human to approve the pairing click.",
            command: "click #authorize-device",
          },
        });
      }, 11_400),
    );

    this.burstTimers.push(
      setTimeout(() => {
        this.bursting = false;
        this.burstTimers = [];
        if (!this.stopped) this.timer = setInterval(() => this.tick(), 9000);
      }, 15_000),
    );

    return { ok: true, durationMs: 15_000 };
  }

  private seed(): void {
    for (const member of CAST) {
      if (this.bus.store.agents.has(member.id)) continue;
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
          threadId: member.kind === "t3-thread" ? `thread:${member.id}` : null,
          computerStationId: member.computerStationId,
        },
      });
    }
    if (this.bus.store.computers.get("computer-rig")?.frame) return;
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
        text: "Floor is live. Personalities on deck.",
      },
    });
  }

  private tick(): void {
    if (this.stopped || this.bursting) return;
    const walk = WALKS[this.step % WALKS.length]!;
    const agent = this.bus.store.agents.get(walk.agentId);
    if (agent && canAdvance(agent)) {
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

    const grok = this.bus.store.agents.get("grok-bot");
    if (canAdvance(grok)) {
      const frame = FRAMES[this.step % FRAMES.length]!;
      this.bus.publish({
        type: "computer.frame",
        source: "simulator",
        payload: { stationId: "computer-rig", ...frame },
      });
    }

    if (this.step > 0 && this.step % 4 === 0) {
      this.bus.publish({
        type: "thread.milestone",
        source: "simulator",
        payload: {
          source: "thread.run_settled",
          threadId: "thread:t3-forge",
          projectId: "project:r2-t3",
          workflowRunId: null,
          title: "Forge settled a turn",
          detail: "outcome=completed",
        },
      });
    }

    const pending = [...this.bus.store.approvals.values()].some((a) => a.status === "pending");
    if (!pending && canAdvance(grok) && this.step > 0 && this.step % 5 === 0) {
      this.bus.publish({
        type: "approval.requested",
        source: "simulator",
        payload: {
          approvalId: newId("appr_sim"),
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
