import { afterEach, describe, expect, it, vi } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { Simulator } from "../src/simulator.ts";

describe("demo burst", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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
  });

  it("keeps the paused rig and unrelated approvals intact across restarts and bursts", () => {
    vi.useFakeTimers();
    const bus = new StudioBus();
    const simulator = new Simulator(bus);
    simulator.start();
    simulator.start();
    expect(vi.getTimerCount()).toBe(1);
    bus.publish({ type: "computer.control", action: "pause" });
    bus.publish({
      type: "approval.requested", source: "dot", agentId: "dot",
      approvalId: "agent-owned", title: "Check", command: "review",
    });
    const rig = bus.snapshot().computers[0];
    simulator.stop();
    simulator.start();
    simulator.burst();
    vi.advanceTimersByTime(35_000);
    expect(bus.snapshot().computers[0]).toEqual(rig);
    expect(bus.snapshot().approvals.map((a) => a.status)).toEqual(["pending"]);
    simulator.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects demo schedules on a live bus before queuing timers", () => {
    vi.useFakeTimers();
    const simulator = new Simulator(new StudioBus({ mode: "t3-live" }));
    expect(() => simulator.start()).toThrow();
    expect(() => simulator.burst()).toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });
});
