import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mapMilestone, mapThreadSnapshot } from "@r2-t3/t3-adapter";
import { expect, it, onTestFinished, vi } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { readCheckpoint, writeCheckpoint } from "../src/checkpoint.ts";
import { runDoctor } from "../src/doctor.ts";
import * as journal from "../src/journal.ts";
import { journalPath } from "../src/runtime.ts";

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "r2-compact-"));
  onTestFinished(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });
  const base = join(dir, "bus");
  return { base, dir, logPath: journalPath(base) };
}

function message(i: number) {
  return { id: "event-" + i, type: "agent.message", payload: { agentId: "dot", from: "Dot", text: "status 文 " + i } };
}

it.each(["", "-1", "0", "1.5", "NaN", "Infinity", "1e6", "9007199254740992"])(
  "rejects invalid limits %s before opening a journal", value => {
    for (const key of ["STUDIO_BUS_MAX_JOURNAL_EVENTS", "STUDIO_BUS_MAX_JOURNAL_BYTES", "STUDIO_BUS_RETENTION_MS"]) {
      expect(() => new StudioBus({ retention: { [key]: value } })).toThrow(key);
    }
  },
);

it("compacts on elapsed write age and keeps active state even above the byte budget", () => {
  const { logPath } = setup();
  vi.useFakeTimers();
  const options = { logPath, mode: "t3-degraded", retention: { STUDIO_BUS_RETENTION_MS: "50" } } as const;
  const bus = new StudioBus(options);
  const at = new Date().toISOString();
  bus.publishBatch(mapMilestone({
    type: "thread.needs_input", id: "open", occurredAt: at, threadId: "alpha", requestId: "r1", kind: "approval",
  }, at, { environmentId: "air" }));
  const before = bus.snapshot();
  expect(before.approvals).toHaveLength(1);
  vi.advanceTimersByTime(51);
  const restarted = new StudioBus(options);
  expect(restarted.journalHealth?.compactions).toBe(1);
  expect(restarted.snapshot().milestones).toEqual([]);
  const tiny = { ...options, retention: { STUDIO_BUS_MAX_JOURNAL_BYTES: "100" } };
  const small = new StudioBus(tiny);
  small.publish(message(1));
  expect(small.journalHealth?.overBudget).toBe(true);
  expect(new StudioBus(tiny).snapshot()).toMatchObject({ agents: before.agents, approvals: before.approvals });
});

it("preserves hidden rows, pending approvals, and a subsequent identical unarchive across snapshots", () => {
  const { logPath } = setup();
  const options = { logPath, mode: "t3-live", retention: { STUDIO_BUS_MAX_JOURNAL_EVENTS: "1" } } as const;
  const bus = new StudioBus(options);
  const at = new Date().toISOString();
  const rows = mapThreadSnapshot({ threadId: "alpha", status: "waiting", updatedAt: at }, "air");
  bus.reconcileThreads(rows);
  bus.publishBatch(mapMilestone({
    type: "thread.needs_input", id: "open", occurredAt: at, threadId: "alpha", requestId: "r1", kind: "approval",
  }, at, { environmentId: "air" }));
  const before = bus.snapshot();
  bus.reconcileThreads([]);
  const restart = new StudioBus(options);
  expect(restart.snapshot().agents).toEqual([]);
  restart.reconcileThreads(rows);
  expect(restart.snapshot().agents).toEqual(before.agents);
  expect(restart.snapshot().approvals).toEqual(before.approvals);
  expect(restart.snapshot().approvals[0]?.status).toBe("pending");
});

it("retries a failed replacement without losing an accepted append or consuming a stray temp file", () => {
  const { logPath, dir } = setup();
  const options = { logPath, retention: { STUDIO_BUS_MAX_JOURNAL_EVENTS: "2" } };
  const bus = new StudioBus(options);
  bus.publish(message(1));
  vi.spyOn(journal, "atomicWrite").mockImplementationOnce(() => { throw new Error("disk full"); });
  bus.publish(message(2));
  expect(bus.journalHealth?.compactionFailed).toBe(true);
  writeFileSync(logPath + ".crashed.tmp", "{");
  const restart = new StudioBus(options);
  expect(restart.snapshot().messages).toEqual(bus.snapshot().messages);
  expect(restart.journalHealth).toMatchObject({ compactions: 1, compactionFailed: false });
  expect(readdirSync(dir)).toHaveLength(2);
  if (process.platform !== "win32") expect(statSync(logPath).mode & 0o077).toBe(0);
});

it("rejects corrupted snapshots, mixed modes and entirely invalid journals without modifying them", () => {
  const { logPath } = setup();
  const bus = new StudioBus({ logPath });
  bus.publish(message(1));
  bus.compact();
  expect(() => new StudioBus({ logPath, mode: "t3-live" })).toThrow(/line 1/);
  for (const bad of [readFileSync(logPath, "utf8").replace("status", "tampered"), "not json", "{", "{}\n"]) {
    writeFileSync(logPath, bad);
    expect(() => new StudioBus({ logPath })).toThrow(/line 1/);
    expect(readFileSync(logPath, "utf8")).toBe(bad);
  }
});

it.each(["garbage\n", "{", "{}\n", "broken 文"])("recovers one damaged suffix %s and persists a safe count", async tail => {
  const { base, logPath } = setup();
  const bus = new StudioBus({ logPath });
  bus.publish(message(1));
  bus.compact();
  appendFileSync(logPath, tail);
  const bytes = readFileSync(logPath);
  const doctor = await runDoctor({ STUDIO_BUS_LOG: base }, { nodeVersion: "24", pnpmVersion: "10", tailscalePath: null });
  expect(doctor.checks.find(c => c.id === "journal")).toMatchObject({ level: "amber", summary: expect.stringContaining("1 corrupt tails") });
  expect(readFileSync(logPath)).toEqual(bytes);
  const restart = new StudioBus({ logPath });
  restart.publish(message(2));
  const recovered = new StudioBus({ logPath });
  expect(recovered.snapshot().journal?.recoveredTails).toBe(1);
  expect(recovered.snapshot().messages.map(m => m.id)).toEqual(["event-1", "event-2"]);
});

it("does not trust a checkpoint past the last intact record even after a larger snapshot rewrite", () => {
  const { logPath } = setup();
  const bus = new StudioBus({ logPath });
  bus.publish(message(1));
  const progress = { cursors: { "thread.needs_input": "one" }, historyGapAt: new Date().toISOString() };
  writeCheckpoint(logPath, progress, ".air", bus.journalPosition);
  appendFileSync(logPath, "broken");
  writeCheckpoint(logPath, progress, ".fsd");
  const restart = new StudioBus({ logPath });
  expect(readCheckpoint(logPath, ".air", restart.journalPosition)).toEqual(progress);
  expect(readCheckpoint(logPath, ".fsd", restart.journalPosition).cursors).toEqual({});
});

it("bounds 5,000 events and replays the compacted journal without replaying old transitions", () => {
  const { logPath } = setup();
  const options = { logPath, retention: { STUDIO_BUS_MAX_JOURNAL_EVENTS: "250", STUDIO_BUS_MAX_JOURNAL_BYTES: "65536" } };
  const bus = new StudioBus(options);
  for (let i = 0; i < 5000; i++) bus.publish(message(i));
  bus.compact();
  const bytes = statSync(logPath).size;
  const raw = readFileSync(logPath);
  expect(bytes).toBeLessThanOrEqual(65536);
  expect(bus.journalHealth!.compactions).toBeGreaterThanOrEqual(20);
  expect(bus.journalHealth!.events).toBe(0);
  const start = performance.now();
  const replay = new StudioBus(options);
  const elapsed = performance.now() - start;
  console.log(`5000 events, ${bytes} compacted bytes, ${elapsed.toFixed(3)} ms startup`);
  expect(elapsed).toBeLessThan(1000);
  expect(replay.snapshot()).toEqual(bus.snapshot());
  expect(replay.snapshot().messages).toHaveLength(80);
  replay.publish(message(4999));
  replay.compact();
  expect(readFileSync(logPath)).toEqual(raw);
});

it("reapplies tighter limits on a snapshot-only restart and leaves the next restart unchanged", () => {
  const { logPath } = setup();
  const bus = new StudioBus({ logPath });
  for (let i = 0; i < 100; i++) bus.publish(message(i));
  bus.compact();
  const options = { logPath, retention: { STUDIO_BUS_MAX_JOURNAL_EVENTS: "3" } };
  const restart = new StudioBus(options);
  expect(restart.journalHealth?.compactions).toBe(2);
  expect(restart.snapshot().messages.map(m => m.id)).toEqual(["event-97", "event-98", "event-99"]);
  expect(new StudioBus(options).snapshot()).toEqual(restart.snapshot());
});

it("bounds byte-heavy history before the event limit and restores a multi-chunk snapshot", () => {
  const { logPath } = setup();
  const options = { logPath, retention: { STUDIO_BUS_MAX_JOURNAL_BYTES: "100000" } };
  const bus = new StudioBus(options);
  for (let i = 0; i < 5; i++) {
    const event = message(i);
    event.payload.text = "文".repeat(8000);
    bus.publish(event);
  }
  expect(bus.journalHealth?.compactions).toBe(1);
  expect(statSync(logPath).size).toBeLessThanOrEqual(100000);
  expect(statSync(logPath).size).toBeGreaterThan(65536);
  expect(new StudioBus(options).snapshot()).toEqual(bus.snapshot());
});
