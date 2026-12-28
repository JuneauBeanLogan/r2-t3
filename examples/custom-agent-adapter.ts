import type { LabState, StudioEvent } from "@r2-t3/shared";

export interface CustomAgentAdapterOptions {
  busUrl?: string;
  writeToken: string;
  readToken: string;
  agentId: string;
  name: string;
  source?: StudioEvent["source"];
}

export function customAgentPayload(options: CustomAgentAdapterOptions, text: string) {
  return {
    id: `custom_${crypto.randomUUID()}`,
    type: "agent.message" as const,
    source: options.source ?? "studio-bus",
    payload: { agentId: options.agentId, from: options.name, text },
  };
}

export async function publishCustomAgent(options: CustomAgentAdapterOptions, text: string) {
  const response = await fetch(`${options.busUrl ?? "http://127.0.0.1:8787"}/api/ingest`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${options.writeToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(customAgentPayload(options, text)),
  });
  if (!response.ok) throw new Error(`ingest failed (${response.status})`);
  return (await response.json()) as { event: StudioEvent };
}

export async function readStudioState(options: CustomAgentAdapterOptions) {
  const response = await fetch(`${options.busUrl ?? "http://127.0.0.1:8787"}/api/state`, {
    headers: { authorization: `Bearer ${options.readToken}` },
  });
  if (!response.ok) throw new Error(`state failed (${response.status})`);
  return (await response.json()) as LabState;
}

export async function subscribeStudio(
  options: CustomAgentAdapterOptions,
  onStudio: (event: StudioEvent) => void,
  lastEventId?: string,
  onError: (error: unknown) => void = () => console.error("Studio Bus stream interrupted"),
) {
  const response = await fetch(`${options.busUrl ?? "http://127.0.0.1:8787"}/api/events`, {
    headers: {
      authorization: `Bearer ${options.readToken}`,
      ...(lastEventId ? { "last-event-id": lastEventId } : {}),
    },
  });
  if (!response.ok || !response.body) throw new Error(`sse failed (${response.status})`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  void (async () => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const data = frame.match(/^data: (.+)$/m)?.[1];
        if (!/^event: studio$/m.test(frame) || !data) continue;
        const payload = JSON.parse(data) as { event: StudioEvent };
        onStudio(payload.event);
      }
    }
  })().catch(onError);
  return () => reader.cancel();
}
