import { startAdapter, type AdapterHandle } from "@r2-t3/t3-adapter";
import { StudioBus } from "./bus.ts";
import { startServer } from "./server.ts";
import { Simulator } from "./simulator.ts";

const port = Number(process.env.STUDIO_BUS_PORT ?? 8787);
const bus = new StudioBus();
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
      onEvents: (events) => {
        for (const event of events) bus.publish(event);
      },
      onStatus: (status) => {
        if (status === "live") {
          bus.store.mode = "t3-live";
          simulator.stop();
        } else if (status === "degraded") {
          bus.store.mode = "t3-degraded";
          simulator.start();
        }
      },
    });
    const reachable = await adapter.probe();
    if (!reachable) {
      bus.store.mode = "t3-degraded";
      simulator.start();
    }
  }

  startServer({
    port,
    bus,
    webhook: {
      secret: process.env["T3_WEBHOOK_SECRET"],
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
