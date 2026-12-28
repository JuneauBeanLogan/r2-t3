export const STYLES = {
  auto: "From my idea",
  cinematic: "Cinema",
  miniature: "Miniature",
  paper: "Paper cutout",
  natural: "Documentary",
} as const;

export type Style = keyof typeof STYLES;
export type Aspect = "9:16" | "16:9";
export interface FlowBrief {
  idea: string;
  aspect: Aspect;
  style: Style;
}

export type ClaudeWriter = "haiku" | "sonnet";
export type Writer = ClaudeWriter | "qwen";
export const WRITERS: Record<Writer, string> = { haiku: "Haiku", sonnet: "Sonnet", qwen: "Qwen" };
export function fullName(writer: Writer) {
  return writer === "qwen" ? WRITERS.qwen : "Claude " + WRITERS[writer];
}
export interface Director {
  writer: Writer | null;
  render: boolean;
}

export const IDEA_LIMIT = 2400;
export const PROMPT_LIMIT = 2400;
// The workspace writer adds to an intact idea. Leave room for its two
// sentences plus the timing, frame and look. A longer idea can use the guide.
export const WORKSPACE_IDEA_LIMIT = PROMPT_LIMIT - 600;

// The quick action in Talk can use the selected local workspace model.
// It never starts billable work. The caption and the director share this rule.
export function quickWriter(selected: Writer | null, idea: string) {
  return selected === "qwen" && idea.length <= WORKSPACE_IDEA_LIMIT ? "qwen" : null;
}

export const FLOW_URL = "https://flow.google.com/";

export function isAspect(aspect: unknown): aspect is Aspect {
  return aspect === "9:16" || aspect === "16:9";
}

export function isBrief(value: unknown): value is FlowBrief {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.keys(value).length === 3 &&
    "idea" in value && typeof value.idea === "string" && !!value.idea.trim() && value.idea.length <= IDEA_LIMIT &&
    "aspect" in value && isAspect(value.aspect) &&
    "style" in value && typeof value.style === "string" && Object.hasOwn(STYLES, value.style);
}
