import { describe, expect, it } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { rebalanceFleet } from "../src/fleet.ts";
import { runMissionChain } from "../src/missionChain.ts";
import { normalizeEvent } from "../src/normalize.ts";

describe("mission chain", () => {
  it("runs four stages and ends on a Liora ship approval", async () => {
    const bus = new StudioBus();
    const seen: string[] = [];
    bus.subscribe((event) => seen.push(event.type));
    const result = await runMissionChain(bus, { delayMs: 0 });
    expect(result.stages).toBe(4);
    expect(seen.filter((type) => type === "agent.state").length).toBeGreaterThanOrEqual(4);
    const approval = bus.store.approvals.get(result.approvalId);
    expect(approval?.title).toBe("4-stage chain converged — tap to ship");
    expect(approval?.status).toBe("pending");
    expect(bus.snapshot().agents.find((agent) => agent.id === "t3-neon")?.speech).toMatch(/audit/i);
  });
});

describe("fleet.rebalanced", () => {
  it("normalizes a rebalance payload", () => {
    const event = normalizeEvent({
      type: "fleet.rebalanced",
      nodeId: "cloud",
      fromNodeId: "zamboni",
      reason: "Shift Swarm Load",
      loads: { zamboni: 50, rushbox: 41, cloud: 45 },
    });
    expect(event.type).toBe("fleet.rebalanced");
    expect(event.payload).toMatchObject({ nodeId: "cloud", fromNodeId: "zamboni" });
  });

  it("shifts load off the selected node", () => {
    const bus = new StudioBus();
    const before = bus.store.fleet.find((node) => node.id === "zamboni")!.load;
    const fleet = rebalanceFleet(bus, "zamboni");
    const after = fleet.find((node) => node.id === "zamboni")!.load;
    expect(after).toBeLessThan(before);
    expect(bus.snapshot().fleet.find((node) => node.id === "zamboni")?.load).toBe(after);
    const second = rebalanceFleet(bus, "zamboni");
    const secondLoad = second.find((node) => node.id === "zamboni")!.load;
    expect(secondLoad).not.toBe(after);
  });
});
