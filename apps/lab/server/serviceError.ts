/** Only these categories cross the loopback boundary. Never echo an upstream
 * error: a provider can quote prompts or credentials in its response. */
export class FlowError extends Error {
  constructor(readonly code: "busy" | "provider" | "denied" | "refused" | "timeout" | "invalid") {
    super(code);
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function readProvider(response: Response, limit: number): Promise<unknown> {
  if (!response.ok || !response.body || response.redirected || Number(response.headers.get("content-length")) > limit) {
    void response.body?.cancel().catch(() => {});
    if (response.status === 401 || response.status === 403) throw new FlowError("denied");
    if (response.status === 429) throw new FlowError("busy");
    throw new FlowError("provider");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let count = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode()) as unknown;
      count += value.byteLength;
      if (count > limit) {
        void reader.cancel().catch(() => {});
        throw new FlowError("provider");
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    throw new FlowError("provider");
  } finally {
    reader.releaseLock();
  }
}
