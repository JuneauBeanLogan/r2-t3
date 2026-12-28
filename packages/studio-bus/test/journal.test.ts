import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { StudioBus, TransitionError } from "../src/bus.ts";
import { rebalanceFleet } from "../src/fleet.ts";

function journal(): string {
  const dir = mkdtempSync(join(tmpdir(), "r2-t3-journal-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "events.jsonl");
}

const message = {
  id: "evt_one",
  type: "agent.message",
  payload: { agentId: "dot", from: "Dot", text: "ready · ✓" },
};

describe("journal commits", () => {
  it("does not apply, deduplicate, or announce a failed append", () => {
    const logPath = journal();
    const bus = new StudioBus({ logPath });
    const before = bus.snapshot();
    const listener = vi.fn();
    bus.subscribe(listener);
    mkdirSync(logPath);
    expect(() => bus.publish(message)).toThrow();
    expect(() => rebalanceFleet(bus, "zamboni")).toThrow();
    expect(bus.snapshot()).toEqual(before);
    expect(listener).not.toHaveBeenCalled();

    rmdirSync(logPath);
    bus.publish(message);
    bus.publish(message);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(new StudioBus({ logPath }).snapshot().messages).toHaveLength(1);
    if (process.platform !== "win32") expect(statSync(logPath).mode & 0o077).toBe(0);
  });

  it("validates before writing and replays nudges and fleet movement exactly once", () => {
    const logPath = journal();
    const bus = new StudioBus({ logPath });
    bus.publish({
      type: "agent.state",
      source: "simulator",
      payload: {
        agentId: "grok-bot", kind: "grok-bot", stationId: "computer-rig",
        computerStationId: "computer-rig", status: "working",
      },
    });
    const before = bus.snapshot();
    expect(() => bus.publish({ type: "computer.control", action: "handback" })).toThrow(TransitionError);
    expect(() => bus.nudge("missing", "hello")).toThrow(TransitionError);
    expect(bus.snapshot()).toEqual(before);
    expect(bus.nudge("grok-bot", " check the clock ", "voice").task).toBe("check the clock");
    rebalanceFleet(bus, "zamboni");
    const after = bus.snapshot();
    expect(after.computers[0]?.lastNudge).toBe("check the clock");
    expect(after.messages.map((m) => m.text)).toEqual(["Voice nudge: check the clock"]);
    expect(after.fleet.find((n) => n.id === "cloud")?.worktrees).toContain("grok/chassis");
    expect(readFileSync(logPath, "utf8").trim().split("\n")).toHaveLength(3);
    expect(new StudioBus({ logPath }).snapshot()).toEqual(after);
  });

  it("repairs only a torn final append, preserving multibyte records and later writes", () => {
    const logPath = journal();
    const text = "文".repeat(48 * 1024);
    new StudioBus({ logPath }).publish({ ...message, payload: { ...message.payload, text } });
    appendFileSync(logPath, '{"id":"evt_torn","type":');
    new StudioBus({ logPath }).publish({ ...message, id: "evt_two" });
    const { messages } = new StudioBus({ logPath }).snapshot();
    expect(messages.map((m) => m.id)).toEqual(["evt_one", "evt_two"]);
    expect(messages[0]?.text).toEqual(text);
    const complete = readFileSync(logPath, "utf8").trimEnd();
    writeFileSync(logPath, complete);
    new StudioBus({ logPath }).publish({ ...message, id: "evt_three" });
    expect(new StudioBus({ logPath }).snapshot().messages).toHaveLength(3);
  });

  it("reports a broken complete record without exposing its contents or dropping later records", () => {
    const logPath = journal();
    new StudioBus({ logPath }).publish(message);
    appendFileSync(logPath, '{"id":"private value"\n{}\n');
    const before = readFileSync(logPath);
    expect(() => new StudioBus({ logPath })).toThrow(/^Invalid Studio Bus journal record at line 2$/);
    expect(readFileSync(logPath)).toEqual(before);
  });
});

describe("event delivery", () => {
  it("isolates snapshots and replay history from caller mutations", () => {
    const bus = new StudioBus();
    bus.publish(message);
    const frame = bus.publish({ type: "computer.frame", lines: ["line 1"] });
    frame.id = "overwritten";
    const previous = bus.snapshot();
    previous.computers[0]!.frame!.lines.push("fake line");
    previous.messages[0]!.text = "fake message";
    bus.eventsAfter(message.id)[0]!.id = "also overwritten";
    expect(bus.snapshot().computers[0]?.frame?.lines).toEqual(["line 1"]);
    expect(bus.snapshot().messages[0]?.text).toBe(message.payload.text);
    expect(bus.eventsAfter(message.id)[0]?.id).toMatch(/^evt_/);
  });

  it("resumes from the snapshot for an expired cursor without forgetting older duplicate ids", () => {
    const bus = new StudioBus();
    for (let index = 0; index <= 500; index++) bus.publish({ ...message, id: `m${index}` });
    expect(bus.eventsAfter("m0")).toEqual([]);
    expect(bus.eventsAfter("m499").map((e) => e.id)).toEqual(["m500"]);
    bus.publish({ ...message, id: "m0" });
    expect(bus.snapshot().messages).toHaveLength(80);
    expect(bus.snapshot().messages.at(-1)?.id).toBe("m500");
  });

  it("does not fail an accepted event when a subscriber throws", () => {
    const warning = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => warning.mockRestore());
    const bus = new StudioBus();
    const listener = vi.fn();
    bus.subscribe(() => { throw new Error("client disconnected"); });
    bus.subscribe(listener);
    bus.publish(message);
    bus.publish(message);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledTimes(1);
  });
});
