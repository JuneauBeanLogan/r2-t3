import { describe, expect, it, vi } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { Simulator } from "../src/simulator.ts";

describe("demo burst", () => {
  it("returns a 15s window and can be started", () => {
    vi.useFakeTimers();
    const bus = new StudioBus();
    const simulator = new Simulator(bus);
    simulator.start();
    const result = simulator.burst();
    expect(result).toEqual({ ok: true, durationMs: 15_000 });
    vi.advanceTimersByTime(12_000);
    expect([...bus.store.approvals.values()].some((approval) => approval.id.startsWith("appr_burst_"))).toBe(
      true,
    );
    simulator.stop();
    vi.useRealTimers();
  });
});
