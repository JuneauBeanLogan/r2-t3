import { MODEL_LINE_FAMILY, type Agent, type ModelFamily, type ModelLine } from "@r2-t3/shared";

const LINE: Record<ModelLine, string> = {
  gemini: "Gemini",
  claude: "Claude",
  gpt: "GPT",
  codex: "Codex",
  grok: "Grok",
};

const FAMILY: Partial<Record<ModelFamily, string>> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  xai: "xAI",
};

/** Latest selection on this thread, independent of tool access or account status. */
export function selectedModel({ modelLine, modelFamily }: Agent): string | undefined {
  if (modelLine && MODEL_LINE_FAMILY[modelLine] === modelFamily) return LINE[modelLine];
  return FAMILY[modelFamily];
}
