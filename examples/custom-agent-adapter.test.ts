import { describe, expect, it } from "vitest";
import {
  customAgentPayload,
  publishCustomAgent,
  readStudioState,
  subscribeStudio,
} from "./custom-agent-adapter.ts";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";

describe("custom agent adapter example", () => {
  it("keeps a typed payload and round-trips against an ephemeral bus", async () => {
    const options = {
      busUrl: "http://127.0.0.1:18790",
      writeToken: "write-token",
      readToken: "read-token",
      agentId: "cron-worker",
      name: "Cron Worker",
    };
    const payload = customAgentPayload(options, "nightly check complete");
    expect(payload.type).toBe("agent.message");
    expect(payload.payload).toMatchObject({
      agentId: "cron-worker",
      from: "Cron Worker",
      text: "nightly check complete",
    });

    const bus = new StudioBus();
    const server = startServer({
      port: 18790,
      host: "127.0.0.1",
      bus,
      readToken: "read-token",
      writeToken: "write-token",
      origins: ["http://127.0.0.1:5173"],
      webhook: { secret: "whsec_" + Buffer.alloc(24, 7).toString("base64") },
    });
    await new Promise((resolve) => server.once("listening", resolve));

    const received: string[] = [];
    const stop = await subscribeStudio(options, (event) => {
      if (event.type === "agent.message") received.push(event.payload.text);
    });
    const published = await publishCustomAgent(options, "nightly check complete");
    expect(published.event.type).toBe("agent.message");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(received).toContain("nightly check complete");

    const state = (await readStudioState(options)) as { messages: Array<{ text: string }> };
    expect(state.messages.some((message) => message.text === "nightly check complete")).toBe(true);

    stop();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });
});
