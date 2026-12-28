import { once } from "node:events";
import { describe, expect, it, vi } from "vitest";
import {
  customAgentPayload,
  publishCustomAgent,
  readStudioState,
  subscribeStudio,
} from "./custom-agent-adapter.ts";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";

describe("custom agent adapter example", () => {
  it("publishes distinct events and receives them over SSE", async ({ onTestFinished }) => {
    const credentials = { writeToken: "write-token", readToken: "read-token" };
    const server = startServer({ ...credentials, port: 0, bus: new StudioBus(), webhook: {} });
    onTestFinished(async () => {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    });
    await once(server, "listening");
    const address = server.address();
    if (typeof address !== "object" || !address) throw new Error("Missing bus address");
    const options = {
      ...credentials,
      busUrl: `http://127.0.0.1:${address.port}`,
      agentId: "cron-worker",
      name: "Cron Worker",
    };
    const text = "nightly check complete";
    const payload = customAgentPayload(options, text);
    expect(payload.type).toBe("agent.message");
    expect(payload.payload).toMatchObject({ agentId: "cron-worker", from: "Cron Worker", text });
    expect(payload.id).not.toBe(customAgentPayload(options, text).id);

    const received: string[] = [];
    const stop = await subscribeStudio(options, (event) => {
      if (event.type === "agent.message") received.push(event.payload.text);
    });
    onTestFinished(stop);
    const published = await publishCustomAgent(options, text);
    expect(published.event.type).toBe("agent.message");
    await vi.waitFor(() => expect(received).toEqual([text]));
    expect((await readStudioState(options)).messages).toMatchObject([{ text }]);
  });
});
