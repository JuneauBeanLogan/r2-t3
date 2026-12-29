import { BOT_IDS, PROFILES, mentions, type BotId } from "../bots.ts";
import { chatIntent } from "./converse.ts";
import { question, routingNotice, simulatorOwner } from "./routing.ts";
import { BOT_NAME, BOT_NAMES, sections } from "./summons.ts";

/**
 * Turns whatever is in the composer into a small plan: a goal, steps with an owner each, and an outcome.
 * Plain pattern matching, run on every keystroke. Nothing here calls a model or the network.
 */

type Kind = "design" | "write" | "make" | "build" | "fix" | "test" | "review" | "ship" | "plan" | "change";

const ACTIONS: Record<Kind, string[]> = {
  design: ["design", "redesign", "draw", "redraw", "sketch", "illustrate", "storyboard", "animate", "restyle", "mock up", "wireframe"],
  write: ["write", "draft", "rewrite", "document", "summarize", "summarise", "edit", "proofread", "translate"],
  make: ["make", "create", "add", "generate", "produce", "prepare", "prep", "put together"],
  build: ["build", "rebuild", "implement", "code", "wire up", "wire", "set up", "hook up", "connect", "integrate", "prototype", "install"],
  fix: ["fix", "debug", "repair", "patch", "resolve", "solve", "investigate", "diagnose"],
  test: ["test", "retest", "verify", "check", "validate", "benchmark", "measure", "profile", "run", "monitor"],
  review: ["review", "refactor", "audit", "read", "clean up", "clean", "tidy up", "tidy", "simplify", "compare", "critique", "inspect"],
  ship: ["deploy", "redeploy", "ship", "launch", "release", "publish", "push", "roll out", "merge"],
  plan: [
    "plan", "scope", "prioritize", "prioritise", "organize", "organise", "schedule", "break down", "track", "sort out", "sort",
    "research", "explore", "find", "map out", "map", "outline", "coordinate", "collect", "gather", "brainstorm", "estimate",
    "look into", "figure out",
  ],
  change: [
    "change", "update", "improve", "polish", "move", "remove", "delete", "replace", "swap", "cut", "shorten", "tighten", "tune",
    "upgrade", "optimize", "optimise", "speed up", "work on", "finish", "convert", "migrate", "reduce", "increase",
    "assign", "give", "hand", "pass", "send",
  ],
};

const KINDS = new Map((Object.entries(ACTIONS) as Array<[Kind, string[]]>).flatMap(([kind, verbs]) => verbs.map((verb) => [verb, kind] as const)));
/** Longest first, so "clean up" is not read as "clean". */
const ACTION = `(?:${[...KINDS.keys()].sort((a, b) => b.length - a.length).join("|").replace(/ /g, String.raw`\s+`)})`;

const EVERYONE = "(?:every(?:one|body)|all four|all of them|the bots)";
const WHO = `(?:${BOT_NAMES}|${EVERYONE})`;
const ASK = "(?:have|ask|tell|get|let|nudge|(?:i|we)(?:'d| would)? (?:want|need|like))";
const POLITE = String.raw`(?:(?:to|should|must|can|could|will|please|needs\s+to)\s+)*`;

/** The start of a new step: "test …", "have Claude …", "Grokbot, …", or "Grokbot deploy …". */
const START = String.raw`(?:please\s+)?(?:(?:${ASK}|pause|stop|resume|wake(?:\s+up)?)\s+(?:${BOT_NAME}|${EVERYONE})\b|(?:${BOT_NAME}|${EVERYONE})\s*(?:[,:]|\s${POLITE}${ACTION}\b)|${ACTION}\b)`;
const JOINER = String.raw`(?:and|then|also|next|finally|lastly|plus|so|after\s+that|afterwards?|followed\s+by|&)`;
/** "and" only separates steps when a step follows it, so "salt and pepper" stays whole. */
const NEXT_STEP = String.raw`(?:\s*,\s*(?:${JOINER}[\s,]+)*|[\s,]+(?:${JOINER}[\s,]+)+)(?=${START})`;
const SPLIT = new RegExp(String.raw`[.;!]+(?=\s|$)\s*|\n+\s*|${NEXT_STEP}`, "gi");

/** "Muse, Claude and Dot" is one group, so its commas and "and" must not count as step breaks. */
const GROUP = new RegExp(
  String.raw`(\b(?:with|by|to|via)\s+)?\b(${BOT_NAME}(?:(?:\s*,\s*(?:(?:and|&)\s+)?|\s+(?:and|&)\s+)${BOT_NAME})+)\b(\s+${ACTION}\b)?`,
  "gi",
);
const GROUPED = new RegExp(String.raw`(${BOT_NAME})&(?=${BOT_NAME}\b)`, "gi");

function group(text: string): string {
  return text.replace(GROUP, (all: string, handed = "", names: string, action = "") =>
    // "…with Muse and Claude review it" really is two steps.
    handed && action ? all : `${handed}${names.replace(/\s*,\s*(?:(?:and|&)\s+)?|\s+(?:and|&)\s+/gi, "&")}${action}`,
  );
}

const ungroup = (text: string) => text.replace(GROUPED, "$1 and ");

const LEAD_IN = new RegExp(
  String.raw`^(?:(?:hey|hi|hello|ok|okay|so|now|right|alright|great|cool|thanks|thank you|um+|uh+|well|like|and|then|also|next|first(?:ly)?|second(?:ly)?|third(?:ly)?|finally|lastly|plus|but|please|just|maybe|r2(?:-?t3)?|(?:can|could|would|will) (?:you|we)(?: please)?|(?:i|we)(?:'d| would)? (?:want|need|like)(?: you)? to|(?:i|we) (?:should|must|gotta|have to)|you (?:need|have) to|let'?s|let us|go ahead and|help me|the (?:goal|idea|plan) is to|(?:i'?m|we'?re) (?:trying|going|looking) to)(?:[\s,]+|$))+`,
  "i",
);

const VERB = new RegExp(String.raw`^(${ACTION})\b(?![-'])\s*(.*)$`, "is");
const TOLD = new RegExp(String.raw`^${ASK}\s+(${WHO})\b(?!')\s*(?:(?:to|that|about|for)\b|:|,)?\s*(.*)$`, "is");
const ADDRESSED = new RegExp(String.raw`^(${WHO})\b(?!')\s*(?:[,:]\s*|\s${POLITE}(?=${ACTION}\b))(.*)$`, "is");
const HANDED = new RegExp(String.raw`^(.+?)\s+(?:with|by|to|via)\s+(${BOT_NAMES})(?:\s+please)?$`, "is");
const ONLY_NAMES = new RegExp(String.raw`^(?:${ASK}\s+)?${WHO}$`, "i");
const EVERYONE_ONLY = new RegExp(String.raw`\b${EVERYONE}\b`, "i");

function* clauses(text: string) {
  let start = 0;
  for (const match of text.matchAll(SPLIT)) {
    const clause = text.slice(start, match.index);
    const separator = match[0].trim();
    // Keep the addressee in “Muse, plan the launch” and the noun in
    // “plan the next release”. “Build it next test it” still has two jobs.
    if (separator === "," && ONLY_NAMES.test(clause.replace(LEAD_IN, "").trim())) continue;
    if (/^next\b/i.test(separator) && /\b(?:the|an?|my|our|your|their|its|his|her)$/i.test(clause)) continue;
    yield clause;
    start = match.index + match[0].length;
  }
  yield text.slice(start);
}

/** "I want a landing page" names the goal without saying what to do. */
const WANT = /^(?:i|we)(?:'d| would)? (?:want|need|like) (.+)$/is;

const QUESTION =
  /^(?:who|what|where|when|why|how|which|is|are|was|were|does|do|did|has|any(?:one|body)?|tell me|show me|catch me up|explain|give me (?:a|an|the) (?:status|update|rundown))\b/i;
const SMALL_TALK =
  /^(?:hi|hello|yo|yes|yeah|yep|sure|ok|okay|no|nope|thanks|thank you|thx|cheers|great|nice|perfect|cool|awesome|love it|good (?:morning|afternoon|evening|night)|help|status|update|rundown|go ahead|do it|never ?mind)(?: (?:so much|a lot|r2(?:-?t3)?|team|everyone|all|there|again))?$/i;
/** Pauses, approvals, and huddles are R2-T3's own business, not steps for a bot. */
const CONTROL = new RegExp(
  String.raw`^(?:(?:pause|stop|halt|freeze|hold|resume|unpause|unfreeze|restart|continue|wake)\b\s*(?:up\s+)?(?:$|(?:${WHO}|it|them|they|all)\b)|(?:approved?|deny|denied|reject(?:ed)?|yes,? approve|don'?t approve|no,? (?:deny|reject))\b|(?:huddle|stand-?up)\b|(?:call|start|hold|have|do) an? (?:quick )?(?:huddle|stand-?up)\b|get (?:everyone|everybody|them all|the team|the bots) together\b)`,
  "i",
);

const DAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";
const DEADLINE = new RegExp(
  String.raw`[\s,]+(by|before)\s+(tonight|today|tomorrow(?:\s+(?:morning|afternoon|evening|night))?|noon|midnight|lunch|eod|(?:the\s+)?end\s+of\s+(?:the\s+)?(?:day|week|month|year)|(?:next\s+|this\s+)?(?:${DAY}|week|weekend|month|sprint)|\d{1,2}(?::\d{2})?\s*(?:am|pm))\b`,
  "i",
);
const PEOPLE = String.raw`(?:(?:we|i)(?!\s+(?:want|need|would|should|must)\b)|you|it|they|people|users|customers|visitors|everyone|the\s+\w+)`;
const SO_THAT = new RegExp(String.raw`(\S)[\s,]+so\s+(?:that\s+(\S.*?)|(${PEOPLE}\s+\S.*?))(?=[.;!?](?:\s|$)|\n|${NEXT_STEP}|$)`, "is");

/** Subjects that point to a bot, for steps where nobody was named. */
const FIELDS: Record<BotId, RegExp> = {
  dot: /\b(?:backlogs?|planning|plans?|roadmaps?|tickets?|milestones?|schedules?|priorit\w*|hand-?offs?|agenda|checklists?|scope|timelines?|sprints?)\b/gi,
  claude: /\b(?:prs?|pull requests?|code\w*|refactor\w*|architecture|apis?|parsers?|docs?|documentation|readme|types|schemas?|functions?|modules?|classes)\b/gi,
  grokbot:
    /\b(?:deploy\w*|fleet|ops|servers?|ci|pipelines?|builds?|launch\w*|releases?|tests?|performance|benchmarks?|logs?|monitoring|infra\w*|databases?|docker|staging|production|prod|uptime|alerts?)\b/gi,
  muse: /\b(?:ui|ux|icons?|logos?|colou?rs?|palettes?|brand\w*|posters?|illustrat\w*|headlines?|taglines?|storyboards?|mood ?boards?|typography|fonts?|layouts?|mock-?ups?|wireframes?|animations?|visuals?|hero|banners?|landing pages?|headers?|footers?|buttons?|screens?|themes?|copy|splash|artwork|mascots?)\b/gi,
};
/** Some verbs settle it whatever the subject is. */
const ALWAYS = {
  build: "studio.build", test: "studio.build", ship: "studio.build", review: "studio.review", plan: "studio.plan",
} as const;
const USUALLY = { design: "studio.design", write: "studio.review", fix: "studio.build" } as const;

const RESULTS: Record<Kind, string> = {
  design: "A design to look at",
  write: "A draft to read",
  make: "Ready to look at",
  build: "A working build",
  fix: "Fixed and checked",
  test: "Results to go on",
  review: "Review notes",
  ship: "Live",
  plan: "A plan to work from",
  change: "Done and reported back",
};

export interface Job {
  /** An override belongs to one exact draft, addressee and position. */
  key: string;
  verb: string;
  rest: string;
  note: string;
  bots: BotId[];
  on: boolean;
}

export interface Board {
  /** plan: there are steps. aside: a question or small talk. call: someone was summoned and is waiting. forming: too early to tell. */
  kind: "plan" | "aside" | "call" | "forming";
  /** What was typed, tidied up, for when there is no plan to draw. */
  said: string;
  goal: string;
  goalOn: boolean;
  jobs: Job[];
  outcome: string;
  outcomeOn: boolean;
  called: BotId[];
  /** The words clearly ask for work, rather than just possibly. */
  firm: boolean;
  /** Something besides steps is in there, like a question or "pause Muse". R2-T3 should read the whole message. */
  mixed: boolean;
  needsReview: boolean;
}

/** What the user has changed on the board by tapping it. */
export interface Edits {
  off: ReadonlySet<string>;
  owner: ReadonlyMap<string, BotId>;
}

export const NO_EDITS: Edits = { off: new Set(), owner: new Map() };

interface Draft {
  verb: string;
  rest: string;
  notes: string[];
  bots: BotId[];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const trimmed = (text: string) => text.replace(/^[\s,:]+|[\s,:?.!]+$/g, "").replace(/,?\s+please$/i, "");
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

function who(names: string): BotId[] {
  return EVERYONE_ONLY.test(names) ? [...BOT_IDS] : mentions(names);
}

/** Enough words to be a thought of its own, and not just the start of "I would like to…". */
function complete(text: string, least: number): boolean {
  return wordCount(text) >= (/^(?:i|we|you|it|can|could|would|will)\b/i.test(text) ? Math.max(least, 6) : least);
}

/** Reads one clause as a step, or returns null when it has neither a verb nor a bot in charge. */
function readClause(clause: string): { verb: string; rest: string; bots: BotId[]; addressed: boolean } | null {
  let text = clause;
  let bots: BotId[] = [];
  let addressed = false;
  const told = TOLD.exec(text);
  const spokenTo = told ?? ADDRESSED.exec(text);
  if (spokenTo) {
    addressed = !told;
    bots = who(spokenTo[1]!);
    text = spokenTo[2]!.replace(LEAD_IN, "").trim();
  } else {
    const handed = HANDED.exec(text);
    if (handed) {
      bots = who(handed[2]!);
      text = handed[1]!.replace(/^(?:assign|give|hand|pass|send)\s+/i, "");
    }
  }
  const verb = VERB.exec(text);
  if (verb) return { verb: verb[1]!.toLowerCase().replace(/\s+/g, " "), rest: ungroup(verb[2]!.trim()), bots, addressed };
  return bots.length > 0 ? { verb: "", rest: ungroup(text), bots, addressed } : null;
}

/** "a new icon set for the launch" becomes "the new icon set", to stand in for "it" further down. */
function definite(object: string): string | null {
  const core = object.split(/\s+(?:for|with|that|which|who|in|on|by|from|to|so|using|about|at|of|into|like)\s+|[,.:(]/i)[0]!.trim();
  if (!core || wordCount(core) > 6) return null;
  if (/^(?:the|my|our|your|his|her|their|its|this|that|these|those|all|every|each|both)\b/i.test(core) || /^[A-Z\d]/.test(core)) return core;
  return `the ${core.replace(/^(?:an?|some)\s+/i, "")}`;
}

function resolve(rest: string, subject: string | null): string {
  if (!subject) return rest;
  if (!rest) return subject;
  if (/^(?:it|them)\b(?!')/i.test(rest)) return rest.replace(/^\w+/, () => subject);
  return /^(?:this|that|these|those)$/i.test(rest) ? subject : rest;
}

function fit(verb: string, text: string): BotId | undefined {
  const kind = KINDS.get(verb);
  if (!kind) return;
  if (kind in ALWAYS) return simulatorOwner(ALWAYS[kind as keyof typeof ALWAYS]);
  let best: BotId | null = null;
  let most = 0;
  let earliest = Infinity;
  for (const id of BOT_IDS) {
    const hits = [...text.matchAll(FIELDS[id])];
    const first = hits[0]?.index ?? Infinity;
    if (hits.length > most || (hits.length > 0 && hits.length === most && first < earliest)) {
      best = id;
      most = hits.length;
      earliest = first;
    }
  }
  if (best) return simulatorOwner("studio.assign", best);
  if (kind in USUALLY) return simulatorOwner(USUALLY[kind as keyof typeof USUALLY]);
}

/** Reads the composer. `about` is the bot this message is already addressed to, if any. */
export function sketch(input: string, about: BotId | null = null, edits: Edits = NO_EDITS): Board | null {
  const raw = input.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();
  if (!raw) return null;
  if (routingNotice(raw) || question(raw)) {
    return {
      kind: "aside", said: raw, jobs: [], called: [], goal: "", outcome: "",
      goalOn: false, outcomeOn: false, firm: false, mixed: true, needsReview: false,
    };
  }

  // Lift out "so that people can sign in" and "by Friday" first, so the steps stay short.
  let due = "";
  let aim = "";
  const work = raw
    .replace(/[^\S\n]+/g, " ")
    .replace(DEADLINE, (_, word: string, when: string) => {
      due = `${word.toLowerCase()} ${when.toLowerCase().replace(new RegExp(DAY), capital).replace("eod", "end of day")}`;
      return "";
    })
    .replace(SO_THAT, (_, before: string, that: string | undefined, people: string | undefined) => {
      aim = capital(trimmed(that ?? people ?? ""));
      return before;
    })
    // A question mark ends a sentence but has to stay readable as one.
    .replace(/\?+(?=\s|$)/g, "?.");

  const drafts: Draft[] = [];
  const lead: string[] = [];
  const called: BotId[] = [];
  let firm = false;
  let mixed = false;
  let aside = false;

  for (const part of sections(work)) {
    called.push(...part.bots);
    const owners = part.bots.length > 0 ? part.bots : about ? [about] : [];
    const before = drafts.length;
    const loose: string[] = [];
    for (const piece of clauses(group(part.text))) {
      const said = piece.trim();
      const clause = said.replace(LEAD_IN, "").trim();
      if (!said) continue;
      if (SMALL_TALK.test(trimmed(said)) || (clause && SMALL_TALK.test(trimmed(clause)))) {
        aside = true;
        continue;
      }
      if (!clause) continue;
      if (CONTROL.test(trimmed(clause)) || chatIntent(clause)) {
        mixed = true;
        continue;
      }
      const last = drafts.length > before ? drafts.at(-1) : undefined;
      const step = readClause(trimmed(clause));
      // "have Claude", with the rest still to come.
      if (ONLY_NAMES.test(trimmed(clause)) || (step && !step.verb && !step.rest)) continue;
      if (!step?.verb && (!step || step.addressed) && (QUESTION.test(step ? step.rest : clause) || /\?$/.test(clause))) {
        if (last) last.notes.push(capital(ungroup(clause)));
        else mixed = true;
        continue;
      }
      if (step) {
        drafts.push({ verb: step.verb, rest: step.rest, notes: [], bots: step.bots.length > 0 ? step.bots : owners });
        firm = true;
      } else if (last) {
        last.notes.push(capital(ungroup(trimmed(clause))));
      } else {
        loose.push(ungroup(trimmed(clause)));
      }
    }
    const words = loose.join(". ");
    if (drafts.length === before && owners.length > 0 && complete(words, part.bots.length > 0 ? 2 : 4)) {
      drafts.push({ verb: "", rest: words, notes: [], bots: owners });
      firm = true;
    } else {
      lead.push(...loose);
    }
  }

  const wanted = lead.map((line) => WANT.exec(line)?.[1]?.trim()).find((object) => object && wordCount(object) > 1) ?? null;
  if (drafts.length === 0 && !mixed) {
    if (wanted) {
      const step = VERB.exec(wanted);
      const thing = /^(?:an?|some|new)\s/i.test(wanted);
      drafts.push({ verb: step ? step[1]!.toLowerCase() : thing ? "make" : "", rest: step ? step[2]! : wanted, notes: [], bots: [] });
    } else if (complete(lead.join(" "), 4)) {
      drafts.push({ verb: "", rest: lead.join(". "), notes: [], bots: [] });
    }
  }

  const object = wanted ?? drafts.find((draft) => draft.verb && draft.rest && !/^(?:it|them|this|that|these|those)\b/i.test(draft.rest))?.rest ?? null;
  const subject = object && definite(object);
  const jobs = drafts.map((draft, index): Job => {
    const rest = draft.verb ? resolve(draft.rest, subject) : draft.rest;
    const key = JSON.stringify([input, about, index]);
    const note = draft.notes.join(". ");
    const owner = edits.owner.get(key);
    const named = owner ? [owner] : draft.bots;
    const suggested = named.length ? undefined : fit(draft.verb, [draft.verb, rest, note].join(" "));
    const bots = suggested ? [suggested] : named;
    if (!draft.verb || !rest || !bots.length || bots.some((id) => !simulatorOwner("studio.assign", id))) {
      firm = false;
    }
    return {
      key,
      verb: capital(draft.verb),
      rest: draft.verb ? rest : capital(rest),
      note,
      bots,
      on: !edits.off.has(key),
    };
  });

  const keys = new Set(jobs.map((job) => job.key));
  const needsReview = [...edits.owner.keys(), ...edits.off].some((key) =>
    key !== "goal" && key !== "outcome" && !keys.has(key),
  );

  const goal = wanted ?? lead[0] ?? object ?? (jobs[0] ? titleOf(jobs[0]) : "");
  const last = jobs.filter((job) => job.on).at(-1) ?? jobs.at(-1);
  const result = aim || RESULTS[KINDS.get(last?.verb.toLowerCase() ?? "") ?? "change"];
  return {
    kind: jobs.length > 0 && firm && !mixed ? "plan" : mixed || aside ? "aside" : called.length > 0 ? "call" : "forming",
    said: capital(raw),
    goal: capital(trimmed(goal.replace(/^(?:an?|some)\s+/i, ""))),
    goalOn: !edits.off.has("goal"),
    jobs,
    outcome: due ? `${result} ${due}` : result,
    outcomeOn: !edits.off.has("outcome"),
    called: [...new Set(called)],
    firm: firm && !needsReview && !mixed,
    mixed,
    needsReview,
  };
}

export function titleOf(job: Pick<Job, "verb" | "rest">): string {
  return [job.verb, job.rest].filter(Boolean).join(" ");
}

export function toggled(edits: Edits, key: string): Edits {
  const off = new Set(edits.off);
  if (!off.delete(key)) off.add(key);
  return { ...edits, off };
}

/** Hands a step to the next bot along. */
export function passedOn(edits: Edits, job: Job): Edits {
  const next = job.bots.length === 1 ? BOT_IDS[(BOT_IDS.indexOf(job.bots[0]!) + 1) % BOT_IDS.length]! : job.bots[0]!;
  return { ...edits, owner: new Map(edits.owner).set(job.key, next) };
}

/** What one bot gets: a line saying what to do, then the context on lines of its own. */
export interface Order {
  bot: BotId;
  title: string;
  text: string;
}

/** One order per bot, covering everything that is switched on. */
export function ordersFor(board: Board): Order[] {
  if (board.kind !== "plan" || !board.firm || board.mixed || board.needsReview) return [];
  const work = new Map<BotId, Job[]>();
  for (const job of board.jobs) {
    if (!job.on) continue;
    for (const bot of job.bots) {
      const assigned = work.get(bot);
      if (assigned) assigned.push(job);
      else work.set(bot, [job]);
    }
  }
  return [...work].map(([bot, jobs]) => {
    const title = jobs
      .map((job, index) => (index === 0 ? titleOf(job) : titleOf(job).replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())))
      .join(", then ");
    const lines = [title, ...jobs.flatMap((job) => job.note || [])];
    if (board.goalOn && board.goal && !title.toLowerCase().includes(board.goal.toLowerCase())) lines.push(`Goal: ${board.goal}`);
    if (board.outcomeOn) lines.push(`Outcome: ${board.outcome}`);
    return { bot, title, text: lines.join("\n") };
  });
}

export function namesOf(bots: BotId[]): string {
  return bots.map((id) => PROFILES[id].name).join(" and ");
}
