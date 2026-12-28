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

export function selectedLine({ modelLine, modelFamily }: Agent): ModelLine | undefined {
  return modelLine && MODEL_LINE_FAMILY[modelLine] === modelFamily ? modelLine : undefined;
}

/** Latest selection on this thread, independent of tool access or account status. */
export function selectedModel(agent: Agent): string | undefined {
  const line = selectedLine(agent);
  return line ? LINE[line] : FAMILY[agent.modelFamily];
}
