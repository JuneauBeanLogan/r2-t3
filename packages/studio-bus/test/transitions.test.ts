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

  it("keeps holds through nudges, new work, and resolutions, and restores a pending wait on handback", () => {
    const bus = new StudioBus();
    seed(bus);
    const gate = { type: "approval.requested", agentId: "grok-bot", title: "Gate", command: "go" };
    bus.publish({ ...gate, approvalId: "one" });
    bus.publish({ ...gate, approvalId: "two" });
    bus.publish({ type: "computer.control", action: "pause" });
    expect(bus.nudge("grok-bot", "new task").status).toBe("paused");
    bus.publish({ type: "computer.control", action: "takeover" });
    seed(bus);
    bus.publish({ type: "approval.resolved", approvalId: "one", decision: "deny" });
    expect(bus.store.agents.get("grok-bot")?.status).toBe("taken-over");
    bus.publish({ type: "computer.control", action: "handback" });
    expect(bus.store.agents.get("grok-bot")?.status).toBe("waiting");
    bus.publish({ type: "approval.resolved", approvalId: "two", decision: "approve" });
    bus.publish({ ...gate, approvalId: "one" });
    expect(bus.store.approvals.get("one")?.status).toBe("denied");
    expect(bus.store.agents.get("grok-bot")?.status).toBe("working");
  });

  it("cannot control a different agent through an occupied rig and releases the seat when vacated", () => {
    const bus = new StudioBus();
    seed(bus);
    expect(() => bus.publish({ type: "computer.control", action: "pause", agentId: "dot" }))
      .toThrow(TransitionError);
    bus.publish({
      type: "agent.state", agentId: "grok-bot", kind: "grok-bot", stationId: "review-desk",
      status: "idle", computerStationId: null,
    });
    expect(bus.store.computers.get("computer-rig")).toMatchObject({ occupantId: null, mode: "idle" });
  });
});
