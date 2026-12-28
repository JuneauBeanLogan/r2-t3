import { describe, expect, it } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { startServer } from "../src/server.ts";

describe("SSE Last-Event-ID", () => {
  it("replays missed events after Last-Event-ID and skips the acknowledged id", async () => {
    const bus = new StudioBus();
    const first = bus.publish({
      id: "evt_one",
      type: "agent.message",
      source: "studio-bus",
      payload: { agentId: "cron-worker", from: "Cron Worker", text: "one" },
    });
    bus.publish({
      id: "evt_two",
      type: "agent.message",
      source: "studio-bus",
      payload: { agentId: "cron-worker", from: "Cron Worker", text: "two" },
    });
    expect(bus.eventsAfter(first.id).map((event) => event.id)).toEqual(["evt_two"]);

    const server = startServer({
      port: 18791,
      host: "127.0.0.1",
      bus,
      readToken: "read-token",
      writeToken: "write-token",
      origins: ["http://127.0.0.1:5173"],
      webhook: {},
    });
    await new Promise((resolve) => server.once("listening", resolve));
    const response = await fetch("http://127.0.0.1:18791/api/events", {
      headers: { authorization: "Bearer read-token", "last-event-id": "evt_one" },
    });
    const reader = response.body!.getReader();
    let text = "";
    const deadline = Date.now() + 1000;
    while (Date.now() < deadline && !text.includes("id: evt_two")) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += new TextDecoder().decode(chunk.value);
    }
    expect(text).toContain("event: snapshot");
    expect(text).toContain("id: evt_two");
    expect(text).not.toContain("id: evt_one");
    await reader.cancel();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });
});
