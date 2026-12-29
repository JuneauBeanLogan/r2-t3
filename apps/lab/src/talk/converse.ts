import type { ApprovalDecision, LabState } from "@r2-t3/shared";
import { BOT_IDS, PROFILES, SPOKEN, describe, mentions, type Bot, type BotId } from "../bots.ts";
import type { BotApproval, Link } from "../useLab.ts";
import { sections } from "./summons.ts";
import { question, routingNotice, simulatorOwner } from "./routing.ts";

/**
 * R2-T3's side of the conversation. The Studio Bus has no chat endpoint, so questions are answered
 * from the state the bus reports and instructions become nudges, pauses, and approvals.
 * This module is pure: it reads what the user said and returns what to say and do.
 */

export type Step =
  | { do: "nudge"; bot: BotId; text: string }
  | { do: "pause"; bot: BotId; paused: boolean }
  | { do: "resolve"; approvalId: string; decision: ApprovalDecision };

export interface Turn {
  text: string;
  steps: Step[];
  /** Offer shortcuts to the bots described in this room report. */
  roster?: boolean;
  /** The bot this turn was about, so "it" works in the next message. */
  topic: BotId | null;
  /** A bot that was called over without being told anything yet. The next message is for it. */
  waiting?: BotId;
  /** Nothing here made sense of the message. */
  lost?: boolean;
}

export interface Context {
  bots: Bot[];
  approvals: BotApproval[];
  link: Link;
  mode: LabState["mode"];
  /** Set when the user arrived through "Talk about this". */
  about: BotId | null;
  /** The bot the last turn was about. */
  topic: BotId | null;
}

const ONE = BOT_IDS.map((id) => SPOKEN[id]).join("|");
const NAME = String.raw`(?:${ONE}|every(?:one|body)|all four|all of them|the (?:bots|team|others)|them all)`;
const NAMES = String.raw`@?${NAME}(?:\s*(?:,\s*and|,|and|&)\s*@?${NAME})*`;
const PRONOUN = String.raw`(?:it|them|they|this bot|that bot)`;

const EVERYONE = /\b(every(one|body)|all four|all of them|them all|the (bots|team|others))\b/i;

const LEAD_IN = /^(?:(?:hey|hi|ok|okay|so|now|please|just|r2(?:-?t3)?|(?:can|could|would|will) you(?: please)?|i(?:'d| would) like you to|i (?:want|need) you to|let'?s)[\s,]+)+/i;
const QUESTION = /^(who|what|where|when|why|how|which|is|are|was|were|does|do|did|has|have|any)\b|\?\s*$/i;
const LEADING_BOTS = new RegExp(String.raw`^${NAMES}[\s,:]+`, "i");

/** Recognize these before the whiteboard treats “update”, “give” or “connect” as jobs. */
export function chatIntent(input: string) {
  const text = input.replace(LEADING_BOTS, "").replace(LEAD_IN, "").replace(/[.!?]+$/, "").trim();
  if (/^(?:pause|stop|halt|freeze|hold)(?: please)?$/i.test(text)) return "pause";
  if (/^(?:resume|unpause|unfreeze|restart|continue|wake up)(?: please)?$/i.test(text)) return "resume";
  if (/^(?:don'?t|do not|never)\b|^(?:cancel|undo)(?: that| it)?$/i.test(text)) return "cancel";
  if (/^(?:(?:who|what) are you|what can (?:you|i) (?:do|ask)|what does this do|how does this work|help(?: me)?)$/i.test(text)) return "help";
  if (/^(?:(?:how (?:do|can|should) (?:i|we)|how to|can we) )?(?:connect|link|use|set up)(?: this| me| r2-?t3)?(?: to)? t3(?: code)?$/i.test(text)) return "setup";
  if (/^(?:status|update|rundown|any updates?|how(?:'s| is) it going|(?:show|list) (?:me )?(?:all )?tasks)$/i.test(text)) return "status";
  if (/^(?:update (?:me|us)|(?:give|show|send) (?:me|us) (?:an? |the )?(?:quick )?(?:updates?|status(?: report)?|rundown))(?:$| (?:on|about|from|please)\b)/i.test(text)) return "status";
}

const VERB =
  /^(add|build|change|check|clean|compare|copy|create|cut|debug|deploy|design|document|draft|draw|edit|explore|find|finish|fix|get|help|improve|investigate|launch|look|make|merge|move|name|open|organi[sz]e|plan|polish|prep|prepare|prioriti[sz]e|proofread|publish|read|record|refactor|release|remove|rename|research|review|rewrite|run|schedule|ship|shorten|sketch|sort|summari[sz]e|test|tidy|tighten|translate|try|tune|update|upgrade|verify|work|write)\b/i;

const FIT: Array<[BotId, RegExp]> = [
  ["muse", /\b(design|icons?|logo|colou?rs?|palette|brand|poster|illustrat\w*|draw|headline|tagline|name|storyboard|mood ?board|copy)\b/i],
  ["claude", /\b(review|refactor|rewrite|draft|docs?|document\w*|summari[sz]e|edit|proofread|write|read|pr|pull request)\b/i],
  ["grokbot", /\b(build|deploy|ship|launch|release|tests?|servers?|ci|bugs?|fix|debug|run|benchmark|performance)\b/i],
];

function named(text: string): BotId[] {
  if (EVERYONE.test(text)) return [...BOT_IDS];
  return mentions(text);
}

export function list(ids: BotId[]): string {
  const names = ids.map((id) => PROFILES[id].name);
  if (names.length === BOT_IDS.length) return "all four";
  if (names.length < 2) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}

function say(text: string, topic: BotId | null = null, steps: Step[] = []): Turn {
  return { text, steps, topic };
}

function clean(task: string): string {
  const text = task.trim().replace(/^(to|please)\s+/i, "").replace(/[\s?.!]+$/, "").replace(/,?\s+please$/i, "");
  return /^(get |grab |on )?(a |some )?coffee( break| run)?$/i.test(text) ? "Coffee run" : text;
}

function handOff(ids: BotId[], task: string, context: Context, reason = ""): Turn {
  const present = ids.filter((id) => simulatorOwner("studio.assign", id) === id &&
    context.bots.some((bot) => bot.id === id && bot.mood !== "away"));
  if (present.length === 0) {
    return say(`I can’t reach ${list(ids)}. There’s been no check-in on the Studio Bus yet.`);
  }
  const text = clean(task);
  if (!/^(?:Coffee run|Huddling)$/i.test(text) && (!VERB.test(text) || !/\s+\S/.test(text))) {
    return { ...say("I couldn’t parse that. Nothing sent."), lost: true };
  }
  if (present.some((id) => context.bots.some((bot) => bot.id === id && bot.mood === "paused"))) {
    return say("A selected bot is paused. Resume it explicitly before assigning work. Nothing sent.");
  }
  return say(
    `${reason}I passed that to ${list(present)}.`,
    present.length === 1 ? present[0]! : null,
    present.map((bot) => ({ do: "nudge", bot, text })),
  );
}

function togglePause(ids: BotId[], paused: boolean, context: Context): Turn {
  const reachable = ids.filter((id) => context.bots.find((bot) => bot.id === id)?.mood !== "away");
  if (reachable.length === 0) return say(`I can’t reach ${list(ids)}. There’s been no check-in on the Studio Bus yet.`);
  const due = reachable.filter((id) => (context.bots.find((bot) => bot.id === id)?.mood === "paused") !== paused);
  const topic = reachable.length === 1 ? reachable[0]! : null;
  if (due.length === 0) {
    const verb = reachable.length === 1 ? "is" : "are";
    return say(`${sentence(list(reachable))} ${verb} already ${paused ? "paused" : "working"}.`, topic);
  }
  const steps: Step[] = due.map((bot) => ({ do: "pause", bot, paused }));
  if (paused) {
    return say(`Paused ${list(due)}. Say “resume ${due.length === 1 ? PROFILES[due[0]!].name : "everyone"}” when you’re ready.`, topic, steps);
  }
  return say(`${sentence(list(due))} ${due.length === 1 ? "is" : "are"} back at work.`, topic, steps);
}

export function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function report(bot: Bot): string {
  const line = describe(bot);
  const quotable = bot.speech && bot.mood !== "away" && bot.mood !== "waiting" && bot.speech !== bot.task;
  return quotable ? `${line} Last I heard: “${bot.speech}”` : line;
}

function roomReport(context: Context): Turn {
  if (context.bots.every((bot) => bot.mood === "away")) {
    return say("None of the four have checked in on the Studio Bus yet. As soon as one does, you’ll see it in the office.");
  }
  return { ...say(context.bots.map(describe).join("\n")), roster: true };
}

function connection(context: Context): string {
  if (context.link === "live" && context.mode === "t3-live") {
    return "T3 Code is connected in read-only mode. Use T3 Code to reply, approve or manage threads.";
  }
  if (context.link === "live" && context.mode === "t3-degraded") {
    return "I’m on the Studio Bus, but T3 Code isn’t answering it. What you see may be out of date.";
  }
  if (context.link === "live") {
    return "The Studio Bus is running its simulator. These bots rehearse tasks here. Connecting T3 Code opens a read-only view.";
  }
  if (context.link === "reconnecting") return "The Studio Bus went quiet a moment ago. I’m trying to get it back.";
  return "The office is running a simulation in your browser. Connecting T3 Code opens a read-only view.";
}

function blockers(context: Context): string {
  const pending = context.approvals.filter((approval) => approval.status === "pending");
  const stuck = context.bots.filter((bot) => bot.mood === "blocked");
  const paused = context.bots.filter((bot) => bot.mood === "paused");
  const lines = [
    ...pending.map((approval) => `${PROFILES[approval.bot].name} needs your OK: ${approval.title}.`),
    ...stuck.map(describe),
  ];
  if (lines.length > 0) return lines.join("\n");
  if (paused.length === 0) return "Nothing’s stuck, and nobody is waiting on you.";
  return `Nothing’s stuck, but ${list(paused.map((bot) => bot.id))} ${paused.length === 1 ? "is" : "are"} paused until you say otherwise.`;
}

/** "Have Claude refactor the parser and pause Muse" is two instructions. */
const NEXT_INSTRUCTION = new RegExp(
  String.raw`(?:,\s*|\s+)(?:and then|and|then)\s+(?=(?:pause|stop|resume|wake|tell|ask|nudge|have|get)\s+(?:up\s+)?${NAME}\b)`,
  "i",
);

/** A newly pending action must never inherit a queued voice or keyboard answer. */
export function samePendingRequest(before: BotApproval[], current: BotApproval[]): boolean {
  const now = current.filter((item) => item.status === "pending");
  if (before.length !== 1 || now.length !== 1) return false;
  const a = before[0]!;
  const b = now[0]!;
  return a.status === "pending" && a.id === b.id && a.requestedAt === b.requestedAt &&
    a.agentId === b.agentId && a.bot === b.bot && a.stationId === b.stationId &&
    a.title === b.title && a.detail === b.detail && a.command === b.command;
}

export function converse(input: string, context: Context): Turn {
  if (context.mode !== "simulator" || context.link === "reconnecting") return say(connection(context));
  const notice = routingNotice(input);
  if (notice) return say(notice);
  const turns = input
    .split(NEXT_INSTRUCTION)
    .flatMap(sections)
    .map(({ bots, text }) => (bots.length > 0 ? answerCall(bots, text, context) : converseOne(text, context)));
  if (turns.length === 0 || turns.some((turn) => turn.lost)) {
    return { ...say("I couldn’t parse that. Nothing sent."), lost: true };
  }
  if (question(input) && turns.some((turn) => turn.steps.length > 0)) {
    return say("I read that as a question. Nothing sent.");
  }
  if (turns.length === 1) return turns[0]!;
  const actions = turns.flatMap((turn) => turn.steps);
  if (actions.length > 1 && (actions.some((step) => step.do === "resolve") ||
      new Set(actions.map((step) => step.do)).size > 1)) {
    return say("Please review one kind of action at a time. Nothing sent.");
  }
  return {
    text: turns.map((turn) => turn.text).join(" "),
    steps: actions,
    topic: turns.at(-1)!.topic,
    waiting: turns.at(-1)!.waiting,
  };
}

const CONTROL = /^(pause|stop|halt|freeze|hold|resume|unpause|unfreeze|restart|continue|wake)\b/i;
const TELL_ME = /^(tell|show|give) (me|us)\b/i;

/** "Hey Muse, …" with or without the comma, since a transcript has none. */
function answerCall(ids: BotId[], said: string, context: Context): Turn {
  const text = said.replace(LEAD_IN, "").trim();
  const only = ids.length === 1 ? ids[0]! : null;
  if (!text) {
    const turn = say(`${sentence(list(ids))} ${only ? "is" : "are"} here. What do you need?`, only);
    return only ? { ...turn, waiting: only } : turn;
  }
  if (CONTROL.test(text) && text.split(/\s+/).length <= 2) return togglePause(ids, /^(pause|stop|halt|freeze|hold)\b/i.test(text), context);
  if (chatIntent(text)) return converseOne(text, { ...context, about: only });
  const asking = QUESTION.test(text) || TELL_ME.test(text);
  if (!only) {
    return asking ? say(ids.map((id) => report(context.bots.find((bot) => bot.id === id)!)).join("\n")) : handOff(ids, text, context);
  }
  const order = !asking && !VERB.test(text) && named(text).length === 0 && text.split(/\s+/).length > 2;
  return order ? handOff(ids, text, context) : converseOne(text, { ...context, about: only });
}

function converseOne(input: string, context: Context): Turn {
  const raw = input.trim().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  const text = raw.replace(LEAD_IN, "").trim() || raw;
  const mentions = named(text);
  const focus = context.about ?? context.topic;
  const refersBack = new RegExp(String.raw`\b${PRONOUN}\b`, "i").test(text);
  const targets = mentions.length > 0 ? mentions : context.about ? [context.about] : refersBack && focus ? [focus] : [];
  const bot = (id: BotId) => context.bots.find((item) => item.id === id)!;

  // Use the same explicit decision in the simulator as on an approval card.
  const pending = context.approvals.filter((approval) => approval.status === "pending");
  const verdict = /^(approve(d)?( it| that)?|yes,? approve( it)?)[.!]*$/i.test(text)
    ? "approve"
    : /^(deny( it| that)?|denied|reject( it| that)?|no,? (deny|reject)( it)?|don'?t approve( it)?)[.!]*$/i.test(text)
      ? "deny"
      : null;
  if (verdict) {
    if (pending.length === 0) return say("Nothing is waiting for your OK right now.");
    if (pending.length > 1) return say("More than one thing is waiting for you. Use the buttons above so we answer the right one.");
    const approval = pending[0]!;
    const name = PROFILES[approval.bot].name;
    return say(verdict === "approve" ? `Approved. ${name} can carry on.` : `Denied. ${name} will hold there.`, approval.bot, [
      { do: "resolve", approvalId: approval.id, decision: verdict },
    ]);
  }

  if (pending.length > 0 && /^(yes|yeah|yep|sure|ok|okay|no|nope|do it)[.!]*$/i.test(raw)) {
    return say(`Is that about ${PROFILES[pending[0]!.bot].name}? Say “approve” or “deny,” or use the buttons above.`);
  }

  const intent = chatIntent(text);
  if (intent === "help") {
    return say("I can show you the simulated team, give a bot a task or pause it.\nTry “What’s everyone working on?” or “Dot, plan the next release”. Open The Office to check Dot’s task, or say “pause Dot”.");
  }
  if (intent === "setup") {
    return say("Start T3 Code on your computer. In the R2-T3 project folder, run pnpm dev:t3 and choose Read only in T3 Code. This simulator stays separate from your real threads.");
  }
  if (intent === "cancel") return say("I didn’t send a new task. To stop a bot that’s already working, say “pause Dot” or name another bot.");
  if (intent === "status" && targets.length === 0) return roomReport(context);

  // Pause and resume
  const pause = intent === "pause" || /^(pause|stop|halt|freeze|hold)\b/i.test(text);
  const resume = intent === "resume" || /^(resume|unpause|unfreeze|restart|continue|wake)\b/i.test(text);
  if ((pause || resume) && /\ball(?: bots| agents)?(?: please)?[.?!]*$/i.test(text)) {
    return togglePause(context.bots.map((item) => item.id), pause, context);
  }
  if ((pause || resume) && targets.length > 0) return togglePause(targets, pause, context);
  if (resume) {
    const paused = context.bots.filter((item) => item.mood === "paused").map((item) => item.id);
    return paused.length > 0 ? togglePause(paused, false, context) : say("Nobody is paused.");
  }
  if (pause) return say("Who should I pause? You can name one of them or say “everyone.”");

  if (
    /^(huddle|stand-?up)\b|\b(call|start|hold|have|do|for) an? (quick )?(huddle|stand-?up)\b|\bget (everyone|them all|the team|the bots) together\b/i.test(text) &&
    !QUESTION.test(text)
  ) {
    const turn = handOff([...BOT_IDS], "Huddling", context);
    return turn.steps.length > 0 ? { ...turn, text: "Calling a huddle. They’re heading to the war-room table now." } : turn;
  }

  // "Tell Dot to…" and "Dot, …" go to whoever is addressed, not to everyone the task mentions.
  const told =
    new RegExp(
      String.raw`^(?:tell|ask|get|have|nudge|ping|remind|send|let|make|give)\s+(${NAMES})\b\s*(?:to\b|that\b|about\b|for\b|:|,)?\s*(.*)$`,
      "is",
    ).exec(text) ??
    (focus ? new RegExp(String.raw`^(?:tell|ask|nudge|ping|remind)\s+(${PRONOUN})\s+(?:to\b|that\b|about\b)?\s*(.*)$`, "is").exec(text) : null);
  if (told) {
    const ids = named(told[1]!);
    const to = ids.length > 0 ? ids : [focus!];
    const task = clean(told[2] ?? "");
    return task ? handOff(to, task, context) : say(`What should I tell ${list(to)}?`, to[0]!);
  }
  const addressed = new RegExp(String.raw`^(${NAMES})\s*[,:]\s*(.+)$`, "is").exec(text);
  if (addressed && !intent && !QUESTION.test(addressed[2]!)) return handOff(named(addressed[1]!), addressed[2]!, context);

  // Questions about the setup
  if (/\bthe (green |amber |little |status )?dot\b/i.test(text)) {
    return say(`That’s my link to the Studio Bus. ${connection(context)}`);
  }
  if (/\b(simulat\w*|rehears\w*|studio bus|connect(ed|ion)|offline|online|for real|real work)\b|\b(is|are) (this|it|you|they|these) (live|real|fake)\b/i.test(text)) {
    return say(connection(context));
  }
  if (/\b(stuck|block(ed|er|ers|ing)|waiting (on|for) me|need(s)? (me|my|anything)|approvals?)\b/i.test(text) && mentions.length === 0) {
    return say(blockers(context));
  }

  if (new RegExp(String.raw`^(?:who(?:'s| is| are)|what(?:'s| is)) (?:${ONE})\??$`, "i").test(text)) {
    const one = bot(mentions[0]!);
    return say(`${one.name} is one of the four in the office. ${roleLine(one.id)}\n${describe(one)}`, one.id);
  }

  if (targets.length > 0 && !intent && VERB.test(text) && !/\?\s*$/.test(text)) return handOff(targets, text, context);
  if (targets.length > 0) {
    if (targets.length === BOT_IDS.length) return roomReport(context);
    return say(targets.map((id) => report(bot(id))).join("\n"), targets.length === 1 ? targets[0]! : null);
  }

  if (
    /^(status|update|rundown|catch me up|office( update| status)?)\b/i.test(text) ||
    (QUESTION.test(text) && /\b(status|up to|going on|happening|office|new|miss|working on|things|busy)\b/i.test(text))
  ) {
    return roomReport(context);
  }
  if (/\b(who('s| is)|anyone|anybody|somebody) (free|available|idle)\b/i.test(text)) {
    const free = context.bots.filter((item) => item.mood === "idle").map((item) => item.id);
    return say(
      free.length > 0
        ? `${sentence(list(free))} ${free.length === 1 ? "is" : "are"} free.`
        : "Everyone has something on, but you can still hand them work. It goes to the front.",
    );
  }

  if (/^(thanks|thank you|thx|cheers|great|nice|perfect|cool|awesome|love it)\b/i.test(text)) return say("Anytime.");
  if (/^(hi|hey|hello|yo|good (morning|afternoon|evening))\b/i.test(raw) && raw.split(/\s+/).length <= 4) {
    const working = context.bots.filter((item) => item.mood === "working");
    return say(working.length > 0 ? `Hey. ${describe(working[0]!)} What do you need?` : "Hey. What do you need?");
  }
  if (/^(yes|yeah|yep|sure|ok|okay|no|nope)[.!]*$/i.test(raw)) return say("Okay. What’s next?");

  // An instruction with nobody named goes to whoever suits it.
  if (VERB.test(text) && !QUESTION.test(text)) {
    const fit = FIT.find(([, pattern]) => pattern.test(text))?.[0] ?? (/^plan\b/i.test(text) ? "dot" : undefined);
    if (!fit) return { ...say("I couldn’t parse that. Nothing sent."), lost: true };
    const reason = fit === "dot" ? "Dot plans the work, so " : `That’s ${PROFILES[fit].name}’s kind of thing, so `;
    return handOff([fit], text, context, reason);
  }

  return {
    ...say("I can’t help with that one. I know what the four bots are doing, and I can hand them work, pause them, or start them again."),
    lost: true,
  };
}

function roleLine(id: BotId): string {
  const lines: Record<BotId, string> = {
    dot: "Dot plans the work and keeps it moving.",
    claude: "Claude reviews, refactors, and writes.",
    grokbot: "Grokbot builds, tests, and launches.",
    muse: "Muse handles design, color, and words.",
  };
  return lines[id];
}
