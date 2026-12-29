import { changeResearch, researchExamples, researchSummary, type ResearchAction } from "@r2-t3/shared";
import { boardSummary, groupCards, type BoardCard } from "@r2-t3/shared";
import type { Agent, AgentKind, LabState, ModelFamily, StationId, StudioEvent } from "@r2-t3/shared";
import { DEFAULT_FLEET, STATIONS } from "@r2-t3/shared";

/**
 * A small studio that runs in the browser when no Studio Bus answers.
 * It speaks the same LabState and StudioEvent shapes as the bus, so the UI cannot tell them apart.
 */

interface Beat {
  stationId: StationId;
  task: string;
  speech: string;
  seconds: number;
}

interface Member {
  id: string;
  kind: AgentKind;
  modelFamily: ModelFamily;
  name: string;
  routine: Beat[];
  huddle: string;
  replies: string[];
}

const CAST: Member[] = [
  {
    id: "dot",
    kind: "dot",
    modelFamily: "studio",
    name: "Dot",
    routine: [
      { stationId: "review-desk", task: "Sketching the API", speech: "Three endpoints. Any more and we’ve drawn it wrong.", seconds: 13 },
      { stationId: "code-bench", task: "Sorting the backlog", speech: "Eleven tickets in, four worth doing today.", seconds: 11 },
      { stationId: "slack-radio", task: "Coffee run", speech: "One flat white, measured.", seconds: 7 },
      { stationId: "code-bench", task: "Writing the spec", speech: "Keeping it to one page.", seconds: 14 },
      { stationId: "review-desk", task: "Mapping the handoffs", speech: "Every arrow needs an owner.", seconds: 10 },
    ],
    huddle: "Who’s on snacks?",
    replies: ["Got it. That goes to the top of my list.", "Logged. I’ll line it up next."],
  },
  {
    id: "duet",
    kind: "duet",
    modelFamily: "anthropic",
    name: "Claude",
    routine: [
      { stationId: "code-bench", task: "Reviewing a PR", speech: "Small diff, good tests. One naming question.", seconds: 15 },
      { stationId: "review-desk", task: "Diagramming edge cases", speech: "The empty state is the one everyone forgets.", seconds: 10 },
      { stationId: "code-bench", task: "Refactoring the parser", speech: "Same behavior, forty fewer lines.", seconds: 14 },
      { stationId: "slack-radio", task: "Tea break", speech: "Back in five with fresh eyes.", seconds: 7 },
      { stationId: "code-bench", task: "Writing tests", speech: "Starting with the case that scared me.", seconds: 12 },
    ],
    huddle: "I brought the list.",
    replies: ["Happy to. I’ll read it through before I touch anything.", "On it. I’ll start with the part that looks easiest to get wrong."],
  },
  {
    id: "grok-bot",
    kind: "grok-bot",
    modelFamily: "xai",
    name: "Grokbot",
    routine: [
      { stationId: "build-bay", task: "Checking the deploy", speech: "Servers are warm and a little bored.", seconds: 10 },
      { stationId: "computer-rig", task: "Running the tests", speech: "Green so far. I don’t trust it yet.", seconds: 13 },
      { stationId: "review-desk", task: "Plotting the launch", speech: "Countdowns look better on a whiteboard.", seconds: 9 },
      { stationId: "computer-rig", task: "Fixing the build", speech: "It was a missing comma. It’s always a missing comma.", seconds: 13 },
      { stationId: "slack-radio", task: "Coffee run", speech: "Refueling.", seconds: 7 },
    ],
    huddle: "I ate the snacks.",
    replies: ["Copy that. Spinning up.", "Roger. Strapping in."],
  },
  {
    id: "muse",
    kind: "muse",
    modelFamily: "studio",
    name: "Muse",
    routine: [
      { stationId: "code-bench", task: "Drawing icons", speech: "Sixteen pixels is plenty if you’re brave.", seconds: 11 },
      { stationId: "slack-radio", task: "Coffee run", speech: "I do my best thinking in this line.", seconds: 7 },
      { stationId: "review-desk", task: "Storyboarding the intro", speech: "Four frames. The third one is the good one.", seconds: 11 },
      { stationId: "code-bench", task: "Choosing colors", speech: "It’s between two whites. This may take a while.", seconds: 13 },
      { stationId: "code-bench", task: "Rewriting the headline", speech: "Shorter. Shorter. There.", seconds: 11 },
    ],
    huddle: "I drew some more.",
    replies: ["Ooh, yes. Clearing my desk.", "Love it. I already have two ideas and one of them is good."],
  },
];

const HUDDLE_FIRST_MS = 26_000;
const HUDDLE_EVERY_MS = 70_000;
const HUDDLE_LENGTH_MS = 10_000;
/** Long enough to walk over to The Office and see the order being worked on. */
const NUDGE_LENGTH_MS = 120_000;
const REPLY_DELAY_MS = 2_200;

type StateListener = (state: LabState) => void;
type EventListener = (event: StudioEvent, state: LabState) => void;

function seed(): LabState {
  const at = new Date().toISOString();
  return {
    mode: "simulator",
    stations: STATIONS,
    agents: CAST.map((member) => {
      const beat = member.routine[0]!;
      return {
        id: member.id,
        kind: member.kind,
        modelFamily: member.modelFamily,
        name: member.name,
        role: "",
        stationId: beat.stationId,
        status: "working",
        task: beat.task,
        speech: beat.speech,
        threadId: null,
        computerStationId: null,
        updatedAt: at,
      };
    }),
    messages: [],
    milestones: [],
    approvals: [],
    computers: [],
    fleet: DEFAULT_FLEET,
    updatedAt: at,
  };
}

class LocalLab {
  private digests = researchExamples();
  private state: LabState = { ...seed(), researchPulse: researchSummary(this.digests) };
  private cards: BoardCard[] = [];

  researchDigests() { return structuredClone(this.digests); }

  research(id: string, action: Exclude<ResearchAction, "add">) {
    const { items, card } = changeResearch(this.digests, id, action, new Date().toISOString());
    if (card) {
      if (this.cards.length >= 1024) throw new Error("Board full");
      this.cards.push(card);
    }
    this.digests = items;
    this.state = { ...this.state, researchPulse: researchSummary(items), board: boardSummary(this.cards) };
    this.commit();
  }

  formGroup() {
    if (this.cards.length + 2 > 1024) throw new Error("Board full");
    this.cards.push(...groupCards("project-" + this.cards.length, new Date().toISOString()));
    this.state = { ...this.state, board: boardSummary(this.cards) };
    this.commit();
  }
  private stateListeners = new Set<StateListener>();
  private eventListeners = new Set<EventListener>();
  private timer: number | null = null;
  private replyTimers = new Set<number>();
  private steps = new Map<string, number>(CAST.map((member) => [member.id, 0]));
  private busyUntil = new Map<string, number>();
  private nextHuddle = 0;
  private sequence = 0;

  snapshot(): LabState {
    return this.state;
  }

  subscribe(onState: StateListener, onEvent: EventListener): () => void {
    this.stateListeners.add(onState);
    this.eventListeners.add(onEvent);
    return () => {
      this.stateListeners.delete(onState);
      this.eventListeners.delete(onEvent);
    };
  }

  start(): void {
    if (this.timer !== null) return;
    const now = Date.now();
    this.nextHuddle = now + HUDDLE_FIRST_MS;
    // Uneven first beats keep the four from moving in lockstep.
    CAST.forEach((member, index) => this.busyUntil.set(member.id, now + 5_000 + index * 2_600));
    this.timer = window.setInterval(() => this.tick(Date.now()), 1000);
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    for (const timer of this.replyTimers) window.clearTimeout(timer);
    this.replyTimers.clear();
  }

  nudge(agentId: string, text: string): void {
    const member = CAST.find((item) => item.id === agentId);
    if (!member) throw new Error("that bot isn’t in the office");
    if (this.isPaused(agentId)) throw new Error("resume this bot explicitly first");
    this.busyUntil.set(agentId, Date.now() + NUDGE_LENGTH_MS);
    this.patch(agentId, { status: "working", task: text, stationId: "code-bench" });
    this.commit();

    const reply = member.replies[this.sequence % member.replies.length]!;
    const timer = window.setTimeout(() => {
      this.replyTimers.delete(timer);
      this.say(member, reply);
    }, REPLY_DELAY_MS);
    this.replyTimers.add(timer);
  }

  setPaused(agentId: string, paused: boolean): void {
    this.busyUntil.set(agentId, Date.now() + 8_000);
    this.patch(agentId, { status: paused ? "paused" : "working" });
    this.commit();
  }

  private tick(now: number): void {
    let changed = false;
    if (now >= this.nextHuddle) {
      this.nextHuddle = now + HUDDLE_EVERY_MS;
      for (const member of CAST) {
        if (this.isPaused(member.id) || (this.busyUntil.get(member.id) ?? 0) > now + 15_000) continue;
        this.patch(member.id, { task: "Huddling", stationId: "review-desk", speech: member.huddle, status: "working" });
        this.busyUntil.set(member.id, now + HUDDLE_LENGTH_MS + Math.random() * 4_000);
        changed = true;
      }
    }
    for (const member of CAST) {
      if (this.isPaused(member.id) || now < (this.busyUntil.get(member.id) ?? 0)) continue;
      const step = (this.steps.get(member.id) ?? 0) + 1;
      const beat = member.routine[step % member.routine.length]!;
      this.steps.set(member.id, step);
      this.busyUntil.set(member.id, now + beat.seconds * 1000);
      this.patch(member.id, { task: beat.task, stationId: beat.stationId, speech: beat.speech, status: "working" });
      changed = true;
    }
    if (changed) this.commit();
  }

  private isPaused(agentId: string): boolean {
    return this.state.agents.find((agent) => agent.id === agentId)?.status === "paused";
  }

  private patch(agentId: string, change: Partial<Agent>): void {
    const updatedAt = new Date().toISOString();
    this.state = {
      ...this.state,
      agents: this.state.agents.map((agent) => (agent.id === agentId ? { ...agent, ...change, updatedAt } : agent)),
      updatedAt,
    };
  }

  private say(member: Member, text: string): void {
    const at = new Date().toISOString();
    this.sequence += 1;
    const id = `local_${this.sequence}`;
    this.patch(member.id, { speech: text });
    this.state = {
      ...this.state,
      messages: [...this.state.messages, { id, agentId: member.id, from: member.name, text, at }].slice(-40),
    };
    const event: StudioEvent = {
      id,
      type: "agent.message",
      at,
      source: "simulator",
      payload: { agentId: member.id, from: member.name, text },
    };
    for (const listener of this.eventListeners) listener(event, this.state);
  }

  private commit(): void {
    for (const listener of this.stateListeners) listener(this.state);
  }
}

export const localLab = new LocalLab();
