import { AGENT_KINDS, STATION_IDS, STATIONS } from "@r2-t3/shared";
import { describe, expect, it } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { normalizeEvent, NormalizeError } from "../src/normalize.ts";
import { Simulator } from "../src/simulator.ts";

describe("studio roster and board contract", () => {
  it("seeds Claude Duet and permits board visits without scheduling Skydive", () => {
    const bus = new StudioBus();
    const simulator = new Simulator(bus);
    try {
      simulator.start();
      expect(bus.store.agents.get("duet")).toMatchObject({ kind: "duet", modelFamily: "anthropic" });
      expect(bus.store.agents.has("skydive")).toBe(false);
      expect(AGENT_KINDS).not.toContain("skydive");
      expect(STATIONS.map((station) => station.id)).toEqual([...STATION_IDS]);
      const visit = { type: "agent.state", agentId: "dot", stationId: "studio-board", status: "working" };
      expect(normalizeEvent({ ...visit, kind: "dot" }).payload).toMatchObject({ stationId: "studio-board" });
      expect(() => normalizeEvent({ ...visit, agentId: "skydive", kind: "skydive" })).toThrow(NormalizeError);
    } finally {
      simulator.stop();
    }
  });
});
