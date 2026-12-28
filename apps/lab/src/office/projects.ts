import { taskDetails, type Bot, type BotId, type Zone } from "../bots.ts";

export const PROJECTS = {
  rocket: "Launch a tiny rocket",
  garden: "Grow a tiny garden",
  print: "Paint the northern lights",
  film: "Make a short film",
};

export type Project = keyof typeof PROJECTS;
export type Model = Project | "note";
export type Step = 0 | 1 | 2 | 3 | 4;
export interface Assignment { bot: BotId; text: string }

export interface Run {
  project: Model;
  /** A tap on a physical slot selects that prop for this local scene. */
  slot?: number;
  step: Step;
  crew: BotId[];
  orders: Assignment[];
  paused: boolean;
}

const ACTIONS = {
  rocket: ["Drawing the flight plan", "Painting the fins", "Checking the payload", "Starting the engines", "Liftoff!"],
  garden: ["Sketching the garden", "Planting the seeds", "Checking the roots", "Making it rain", "First bloom!"],
  print: ["Framing the view", "Painting the peaks", "Mixing the sky colors", "Adding the stars", "The sky lights up!"],
  film: ["Sketching the storyboard", "Painting the sea", "Casting the studio cat", "Loading the projector", "Moonlight voyage"],
  note: ["Drafting a plan", "Writing the details", "Reviewing the draft", "Folding the paper", "Off it goes!"],
};

// Short lines for the cast. The dock carries the literal action and its progress.
const LINES = {
  rocket: ["Aim for the moon?", "Red fins. Faster.", "Snacks packed.", "3… 2… 1…", "There it goes!"],
  garden: ["Right in the sun.", "Three tiny seeds.", "I see roots!", "Rain, on cue.", "Oh, it’s pink!"],
  print: ["Hold that view!", "A little snow…", "One more blue.", "A star goes here.", "Look up!"],
  film: ["What if cats sailed?", "A sea of stars.", "We have a captain!", "Lights down…", "Bon voyage!"],
};

export const STEP_MS = [4400, 4300, 4300, 4300, 4800] as const;
const CAST: BotId[] = ["dot", "muse", "claude", "grokbot"];

/** Only concrete requests for one of the miniature projects use its artwork.
 * Other assignments are illustrated with a paper plane, whatever the subject. */
export function illustration(text: string): Model {
  const targets: [Project, RegExp][] = [
    ["rocket", /\b(?:launch|build|make|fly|design|send)\b.{0,48}?\b(rocket|spaceship)s?\b/i],
    ["garden", /\b(?:grow|build|plant|make|design|start)\b.{0,48}?\b(forest|garden|flowers?|trees?)\b/i],
    ["print", /\b(?:paint|draw|make|capture|sketch|illustrate)\b.{0,48}?\b(northern lights|aurora(?: borealis)?)\b/i],
    ["film", /\b(?:make|direct|shoot|produce|animate|create|screen|show)\b.{0,48}?\b(?:film|movie|video|animation)s?\b/i],
  ];
  let result: Model = "note";
  let first = Infinity;
  for (const [model, target] of targets) {
    const match = target.exec(text);
    if (match && match.index + match[0].length < first) {
      result = model;
      first = match.index + match[0].length;
    }
  }
  return result;
}

export function available(bots: Bot[]): BotId[] {
  return CAST.filter((id) => bots.some((bot) => bot.id === id && bot.mood === "working"));
}

export function begin(bots: Bot[], request: Project | Assignment[]): Run | null {
  const orders = typeof request === "string" ? [] : request;
  const project = typeof request === "string" ? request : illustration(orders.map((o) => o.text).join("\n"));
  // A successful assignment can have just woken a bot. The next snapshot
  // may not have reached React yet, so include its recipient explicitly.
  const assigned = orders.map((order) => order.bot);
  const working = available(bots);
  const crew = project === "note" ? [...new Set(assigned)]
    : CAST.filter((id) => assigned.includes(id) || working.includes(id));
  return crew.length ? { project, orders, crew, step: 0, paused: false } : null;
}

export function lead(run: Run): BotId {
  return run.crew[run.step % run.crew.length]!;
}

export function action(run: Run) {
  return ACTIONS[run.project][run.step]!;
}

export function advance(run: Run): Run | null {
  if (run.step === 4) return null;
  return { ...run, step: (run.step + 1) as Step };
}

export function without(run: Run, id: BotId): Run | null {
  if (!run.crew.includes(id)) return run;
  const crew = run.crew.filter((member) => member !== id);
  return crew.length ? { ...run, crew } : null;
}

export function line(run: Run, bot: Bot): string {
  if (run.project === "note") return bot.label;
  return LINES[run.project][run.step]!;
}

export function castProject(bots: Bot[], run: Run): Bot[] {
  const owner = lead(run);
  return bots.map((bot) => {
    if (!run.crew.includes(bot.id) || bot.mood === "paused") return bot;
    const active = bot.id === owner;
    // First the planner sketches at the board. Each specialist walks to
    // the table for their part and stays to see the finished piece.
    const joined = run.crew.slice(1, run.step + 1).includes(bot.id);
    const zone: Zone = run.step === 0 && active ? "board"
      : run.project === "film" && run.step === 3 && active ? "nook"
      : active || joined || run.step >= 3 ? "table" : "desk";
    const text = run.orders.filter((order) => order.bot === bot.id).map((order) => order.text).join("\n");
    if (text) return { ...bot, zone, ...taskDetails(text), speech: null };
    const task = run.project === "note" ? bot.task : PROJECTS[run.project];
    const label = active ? action(run) : task;
    return { ...bot, zone, label, task, brief: active ? [label] : [], speech: null };
  });
}
