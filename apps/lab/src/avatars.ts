import type { AgentKind, ModelFamily } from "@r2-t3/shared";

export const KIND_COLOR: Record<AgentKind, string> = {
  "grok-bot": "#d7dde6",
  dot: "#7ec8c0",
  muse: "#e25b8a",
  duet: "#d4784a",
  astra: "#c9b48a",
  skydive: "#d7a441",
  "t3-thread": "#8ea0b5",
  "slack-bridge": "#7d9a62",
};

export const FAMILY_COLOR: Record<ModelFamily, string> = {
  xai: "#7ee0ff",
  anthropic: "#d4784a",
  openai: "#10a37f",
  google: "#8ab4f8",
  studio: "#e25b8a",
  squad: "#7d9a62",
};

export const FAMILY_BADGE: Record<ModelFamily, string> = {
  xai: "xAI",
  anthropic: "Claude",
  openai: "Codex",
  google: "Gemini",
  studio: "Studio",
  squad: "Squad",
};

export const FAMILY_GLYPH: Record<ModelFamily, string> = {
  xai: "X",
  anthropic: "A",
  openai: "Cx",
  google: "Ge",
  studio: "St",
  squad: "Sq",
};
