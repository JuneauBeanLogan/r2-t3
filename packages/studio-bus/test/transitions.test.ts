import { describe, expect, it } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { TransitionError } from "../src/store.ts";

function seed(bus: StudioBus) {
  bus.publish({
    type: "agent.state",
    source: "simulator",
    payload: {
      agentId: "grok-bot",
      kind: "grok-bot",
      name: "Grok Bot",
      stationId: "computer-rig",
      status: "working",
      computerStationId: "computer-rig",
    },
  });
}

describe("approval and computer control transitions", () => {
  it("resolves an approval once", () => {
    const bus = new StudioBus();
    seed(bus);
    bus.publish({
      type: "approval.requested",
      payload: {
        approvalId: "appr_1",
        agentId: "grok-bot",
        stationId: "computer-rig",
        title: "Authorize device",
        detail: "pairing",
        command: "click #authorize",
      },
    });
    expect(bus.store.approvals.get("appr_1")?.status).toBe("pending");
    expect(bus.store.agents.get("grok-bot")?.status).toBe("waiting");

    bus.publish({
      type: "approval.resolved",
      payload: { approvalId: "appr_1", decision: "approve", actor: "operator" },
    });
    expect(bus.store.approvals.get("appr_1")?.status).toBe("approved");
    bus.publish({
      type: "approval.resolved",
      payload: { approvalId: "appr_1", decision: "deny", actor: "operator" },
    });
    expect(bus.store.approvals.get("appr_1")?.status).toBe("approved");
  });

  it("walks pause, takeover, and handback", () => {
    const bus = new StudioBus();
    seed(bus);
    expect(bus.store.computers.get("computer-rig")?.mode).toBe("running");

    bus.publish({
      type: "computer.control",
      payload: { stationId: "computer-rig", action: "pause", actor: "operator" },
    });
    expect(bus.store.computers.get("computer-rig")?.mode).toBe("paused");
    expect(bus.store.agents.get("grok-bot")?.status).toBe("paused");

    bus.publish({
      type: "computer.control",
      payload: { stationId: "computer-rig", action: "takeover", actor: "operator" },
    });
    expect(bus.store.computers.get("computer-rig")?.mode).toBe("taken-over");

    bus.publish({
      type: "computer.control",
      payload: { stationId: "computer-rig", action: "handback", actor: "operator" },
    });
    expect(bus.store.computers.get("computer-rig")?.mode).toBe("running");
    expect(bus.store.agents.get("grok-bot")?.status).toBe("working");
  });

  it("rejects illegal control transitions", () => {
    const bus = new StudioBus();
    seed(bus);
    expect(() =>
      bus.publish({
        type: "computer.control",
        payload: { stationId: "computer-rig", action: "handback", actor: "operator" },
      }),
    ).toThrow(/hand back/);
  });
});
