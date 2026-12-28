import { FLOW_URL, PROMPT_LIMIT, type Aspect, type FlowBrief, type Writer } from "./brief.ts";

const messages = {
  denied: "Check the provider key and access on this computer.",
  busy: "The director is busy. Give it a minute.",
  refused: "The director couldn’t use this idea. Try a different scene.",
  disabled: "This service is off. Restart the local director to enable it.",
  stale: "The director has changed. Copy your idea before you reload to check the new model.",
  invalid: "Check that your text fits and try again.",
  timeout: "The provider took too long to answer.",
  provider: "No usable reply came back. Your draft is safe here.",
};

async function send(action: "prompt" | "render", input: object, signal: AbortSignal, writer?: Writer) {
  const response = await fetch("/r2-flow/" + action, {
    method: "POST", body: JSON.stringify(input), credentials: "omit", redirect: "error", signal,
    headers: { "Content-Type": "application/json", "X-R2-Flow": "1", ...(writer && { "X-R2-Writer": writer }) },
  });
  if (response.ok) return response;
  const problem = await response.json().catch(() => null) as { error?: unknown } | null;
  const code = problem?.error;
  throw new Error(typeof code === "string" && Object.hasOwn(messages, code) ? code : "provider");
}

export function describeError(error: unknown) {
  return error instanceof Error && Object.hasOwn(messages, error.message)
    ? messages[error.message as keyof typeof messages] : messages.provider;
}

export async function direct(brief: FlowBrief, writer: Writer, signal: AbortSignal): Promise<string> {
  const response = await send("prompt", brief, signal, writer);
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("prompt" in result) || typeof result.prompt !== "string" ||
      !result.prompt.trim() || result.prompt.length > PROMPT_LIMIT) throw new Error("provider");
  return result.prompt.trim();
}

export async function render(prompt: string, aspect: Aspect, signal: AbortSignal) {
  const response = await send("render", { prompt, aspect, approve: "paid-google-video" }, signal);
  if (response.headers.get("content-type") !== "video/mp4") throw new Error("provider");
  const video = await response.blob();
  if (!video.size) throw new Error("provider");
  return video;
}

export type Handoff = "manual" | "copied" | "blocked" | "opened";

/** The clipboard is the whole handoff. Never put a prompt in a URL. */
export async function transfer(prompt: string, open: boolean, signal: AbortSignal): Promise<Handoff> {
  try {
    await navigator.clipboard.writeText(prompt);
  } catch {
    return "manual";
  }
  if (!open || signal.aborted) return "copied";
  // Some mobile browsers consume the tap while writing the clipboard. Keep
  // a normal link available so the user never has to copy a second time.
  try {
    const tab = window.open("about:blank", "_blank");
    if (!tab) return "blocked";
    tab.opener = null;
    tab.location.replace(FLOW_URL);
    return "opened";
  } catch {
    return "blocked";
  }
}
