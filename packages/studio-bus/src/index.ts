import { startAdapter, type AdapterHandle } from "@r2-t3/t3-adapter";
import { StudioBus } from "./bus.ts";
import { startServer } from "./server.ts";
import { Simulator } from "./simulator.ts";

const port = Number(process.env.STUDIO_BUS_PORT ?? 8787);
const host = process.env.STUDIO_BUS_HOST?.trim() || "127.0.0.1";
const bus = new StudioBus({
  logPath: process.env.STUDIO_BUS_LOG?.trim() || ".r2-t3/studio-bus.jsonl",
});
const simulator = new Simulator(bus);

let adapter: AdapterHandle | null = null;

async function boot(): Promise<void> {
  const mcpUrl = process.env.T3_MCP_URL?.trim();
  if (!mcpUrl) {
    bus.store.mode = "simulator";
    simulator.start();
  } else {
    bus.store.mode = "t3-live";
    adapter = startAdapter({
      mcpUrl,
      token: process.env["T3_MCP_TOKEN"],
      webhookSecret: process.env["T3_WEBHOOK_SECRET"],
      environmentId: process.env.T3_ENVIRONMENT_ID,
      onEvents: (events) => {
        for (const event of events) bus.publish(event);
      },
      onStatus: (status) => {
        if (status === "live") {
          bus.store.mode = "t3-live";
          simulator.stop();
        } else {
          bus.store.mode = "t3-degraded";
          simulator.stop();
        }
      },
    });
    const reachable = await adapter.probe();
    if (!reachable) {
      bus.store.mode = "t3-degraded";
      simulator.stop();
    }
  }

  startServer({
    port,
    host,
    bus,
    token: process.env.STUDIO_BUS_TOKEN,
    readToken: process.env.STUDIO_BUS_READ_TOKEN,
    writeToken: process.env.STUDIO_BUS_WRITE_TOKEN,
    origins: (process.env.STUDIO_BUS_ORIGINS ?? "http://127.0.0.1:5173,http://localhost:5173")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    webhook: {
      secret: process.env["T3_WEBHOOK_SECRET"],
      environmentId: process.env.T3_ENVIRONMENT_ID,
    },
    demoBurst: () => simulator.burst(),
  });
}

boot().catch((error) => {
  console.error(error);
  process.exit(1);
});

export { StudioBus } from "./bus.ts";
export { LabStore, TransitionError } from "./store.ts";
export { normalizeEvent, NormalizeError } from "./normalize.ts";
export { Simulator } from "./simulator.ts";
export { runMissionChain } from "./missionChain.ts";
export { rebalanceFleet } from "./fleet.ts";
