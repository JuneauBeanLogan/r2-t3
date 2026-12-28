import type { Project, Run } from "./projects.ts";
import { FLOW_URL } from "../flow/brief.ts";

// Equipment is a personal display preference, separate from model selection,
// MCP capabilities and T3 thread state. Only built-in tools can have links.
export const MACHINES = {
  projector: { name: "Film projector", scene: "film" },
  press: { name: "Code press", scene: "rocket" },
  easel: { name: "Drawing board", scene: "print" },
  console: { name: "Terminal", scene: "rocket" },
  notebook: { name: "Logbook", scene: "garden" },
  scope: { name: "Telescope", scene: "print" },
  greenhouse: { name: "Greenhouse", scene: "garden" },
  launchpad: { name: "Launch pad", scene: "rocket" },
} as const satisfies Record<string, { name: string; scene: Project }>;

export type Machine = keyof typeof MACHINES;

export type Tool = {
  name: string;
  short?: string;
  machine: Machine;
  href?: string;
};

export const TOOLS = {
  flow: { name: "Google Flow", short: "Flow", machine: "projector", href: FLOW_URL },
  github: { name: "GitHub", machine: "press", href: "https://github.com/" },
  figma: { name: "Figma", machine: "easel", href: "https://www.figma.com/" },
  linear: { name: "Linear", machine: "notebook", href: "https://linear.app/" },
  terminal: { name: "Terminal", machine: "console" },
  vscode: { name: "VS Code", short: "Code", machine: "console", href: "https://vscode.dev/" },
  vercel: { name: "Vercel", machine: "launchpad", href: "https://vercel.com/" },
  sentry: { name: "Sentry", machine: "scope", href: "https://sentry.io/" },
  supabase: { name: "Supabase", machine: "greenhouse", href: "https://supabase.com/" },
  notion: { name: "Notion", machine: "notebook", href: "https://www.notion.so/" },
} as const satisfies Record<string, Tool>;

export type ToolId = keyof typeof TOOLS;
export type Pin = ToolId | Pick<Tool, "name" | "machine"> | null;
export type Stack = [Pin, Pin, Pin];

export function toolFor(pin: Pin): Tool | null {
  return typeof pin === "string" ? TOOLS[pin] : pin;
}

export const LABEL_LIMIT = 28;
export function toolLabel(name: string) {
  return name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, "").trim().slice(0, LABEL_LIMIT);
}

function readPin(value: unknown): Pin {
  if (typeof value === "string" && Object.hasOwn(TOOLS, value)) return value as ToolId;
  if (value && typeof value === "object" && "name" in value && typeof value.name === "string" &&
      "machine" in value && typeof value.machine === "string" && Object.hasOwn(MACHINES, value.machine)) {
    const name = toolLabel(value.name);
    if (name) return { name, machine: value.machine as Machine };
  }
  return null;
}

export function readStack(saved: string | null, demo: boolean): Stack {
  try {
    const values: unknown = saved && JSON.parse(saved);
    if (Array.isArray(values) && values.length === 3) {
      return [readPin(values[0]), readPin(values[1]), readPin(values[2])];
    }
  } catch {
    // Restore a safe starter display if preferences from a prior version fail.
  }
  return demo ? ["github", "figma", "flow"] : [null, null, null];
}

// Only a local Run can cue equipment. Neither a model selection nor the text
// of a T3 thread says anything about which tools are actually being used.
export function slotFor(stack: Stack, run?: Run | null) {
  if (!run) return -1;
  const matches = (pin: Pin) => {
    const tool = toolFor(pin);
    return tool && MACHINES[tool.machine].scene === run.project;
  };
  if (run.slot !== undefined && matches(stack[run.slot] ?? null)) return run.slot;
  return stack.findIndex(matches);
}

/** Picking a tool that's already on the bench trades the two positions. */
export function place(stack: Stack, index: number, pin: Pin): Stack {
  const updated: Stack = [...stack];
  const previous = typeof pin === "string" ? updated.indexOf(pin) : -1;
  if (previous >= 0) updated[previous] = updated[index] ?? null;
  updated[index] = pin;
  return updated;
}
