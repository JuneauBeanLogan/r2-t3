import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { analyzeOps, groupCards, type EnvironmentHealth, type LabState } from "@r2-t3/shared";
import { mapMilestone, type AdapterCursors } from "@r2-t3/t3-adapter";
import { StudioBus } from "../src/bus.ts";
import { readCheckpoint, writeCheckpoint } from "../src/checkpoint.ts";
import { redactState } from "../src/views.ts";
import type { ResetCard } from "../src/board.ts";

const now = Date.UTC(2026, 11, 29, 12);
const at = new Date(now).toISOString();
const privateText = "private-title Bearer private-canary https://secret.invalid";
const leak = /private-title|private-canary|Bearer|https?:\/\/|token/i;
const buildSnapshot = (bus: StudioBus) => redactState(bus.snapshot());

it("recovers a full simulator board and inbox alongside six independent adapter streams", async () => {
  // Load the real clipboard projection without making the bus package depend on React.
  const { fleetSnapshot } = await vi.importActual<{
    fleetSnapshot(state: LabState, now: number): { opsTelemetry: ReturnType<typeof analyzeOps> };
  }>("../../../apps/lab/src/office/FleetInsights.tsx");
  const dir = mkdtempSync(join(tmpdir(), "beta-soak-"));
  onTestFinished(() => {
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const logPath = join(dir, "studio");
  const reset: ResetCard = {
    source: "simulator", at, type: "receipt", id: "receipt", topicId: "beta", replyToId: "third",
    hop: 0, authorAgent: "dot", modelFamily: "openai", artifactRef: "prototype-beta",
    text: privateText, outcome: "passed", run: { environmentId: "air", threadId: "thread", runId: "run" },
  };
  const options = { logPath, boardEvidence: [reset], reportJournal: true };
  const bus = new StudioBus(options);
  const hosts: EnvironmentHealth[] = ["Air", "FSD", "Egghead", "Rushbox", "Slapshot", "Zamboni"]
    .map(label => ({ label, environmentId: label.toLowerCase(), status: "live" }));
  bus.environments = hosts;
  const cursors = hosts.map((): AdapterCursors => ({}));
  const [call, review] = groupCards("beta", at);
  bus.postBoardCard(call);
  expect(() => bus.postBoardCard({ ...review, modelFamily: "xai" })).toThrow(/Independent/);
  bus.postBoardCard(review);
  const third = { ...review, id: "third", replyToId: "beta-review", authorAgent: "dot", modelFamily: "openai" };
  expect(bus.postBoardCard(third).hop).toBe(3);
  expect(() => bus.postBoardCard({ ...review, id: "fourth" })).toThrow(/verified evidence/);
  expect(() => bus.postBoardCard({ ...reset, outcome: "failed" })).toThrow(/Unverified/);

  const input = { title: privateText, takeaway: privateText, category: "agents" };
  let published = 0;
  let pending: LabState["approvals"] | undefined;
  for (let phase = 0; phase < 5; phase++) {
    hosts[1]!.status = phase === 1 ? "degraded" : "live";
    hosts[3]!.status = phase === 2 ? "stale" : "live";
    const online = hosts.filter(host => host.status === "live");
    const previous = structuredClone(cursors);
    for (let j = 0; j < 100; j++) {
      const host = online[j % online.length]!;
      const i = phase * 100 + j;
      const occurredAt = new Date(now - (500 - i) * 1000).toISOString();
      const common = { id: String(i), occurredAt, summary: privateText };
      const milestone = i < 6
        ? { ...common, type: "thread.needs_input" as const, kind: "approval" as const,
            threadId: "pending", requestId: "req" }
        : { ...common, type: "thread.run_settled" as const, threadId: "shared",
            outcome: ["completed", "failed", "interrupted"][Math.floor(i / 6) % 3]! };
      const events = mapMilestone(milestone, occurredAt, host);
      for (const event of events) {
        if (event.type === "agent.state" || event.type === "thread.milestone") event.payload.environmentId = host.environmentId;
        if (event.type === "thread.milestone") published++;
      }
      bus.publishBatch(events);
      cursors[hosts.indexOf(host)]![milestone.type] = "token-" + i;
    }
    for (const [index, host] of hosts.entries()) {
      if (host.status !== "live") expect(cursors[index]).toEqual(previous[index]);
      const suffix = "." + host.environmentId;
      writeCheckpoint(logPath, { cursors: cursors[index]! }, suffix, bus.journalPosition);
    }
    const url = "https://github.com/example/" + phase;
    const id = "digest-" + phase;
    bus.updateResearch("add", id, { ...input, url: url + "?utm_source=token#ref" });
    expect(() => bus.updateResearch("add", "dup", { ...input, url })).toThrow(/Duplicate/);
    bus.updateResearch("pitch", id);
    if (phase === 1) {
      expect(bus.postBoardCard(reset).hop).toBe(0);
      expect(bus.postBoardCard({ ...call, id: "again" }).hop).toBe(1);
    }
    if (phase < 4) bus.compact();
    const view = buildSnapshot(bus);
    pending ??= view.approvals;
    expect(view.approvals).toEqual(pending);
    expect(view.approvals.filter(a => a.status === "pending")).toHaveLength(6);
    expect(view.environments?.filter(h => h.status === "live")).toHaveLength(online.length);
    expect(JSON.stringify(view)).not.toMatch(leak);
    const receipt = fleetSnapshot(view, now);
    expect(JSON.stringify(receipt)).not.toMatch(leak);
    expect(receipt).toMatchObject({ summary: { live: online.length, stale: Number(phase === 2),
      degraded: Number(phase === 1), approvals: 6 } });
  }
  expect(published).toBe(500);
  expect(bus.journalHealth?.compactions).toBe(4);
  for (let i = 5; i < 128; i++) {
    bus.updateResearch("add", "digest-" + i, { ...input, url: "https://github.com/example/" + i });
  }
  expect(() => bus.updateResearch("add", "extra", { ...input, url: "https://github.com/extra" })).toThrow(/full/);
  for (let i = 0; i < 507; i++) {
    for (const card of groupCards("fill-" + i, at)) bus.postBoardCard(card);
  }
  expect(() => bus.postBoardCard(groupCards("extra", at)[0])).toThrow(/full/);
  const cards = bus.boardCards();
  const digests = bus.researchDigests();
  const before = buildSnapshot(bus);
  const ops = analyzeOps(before);
  expect(cards).toHaveLength(1024);
  expect(digests).toHaveLength(128);
  expect(before.researchPulse).toMatchObject({ total: 128, pitched: 5, unread: 123 });
  expect(before.milestones).toHaveLength(80);
  expect(new Set(before.milestones.map(m => m.outcome))).toEqual(new Set(["completed", "failed", undefined]));
  expect(ops.hosts).toHaveLength(6);
  for (const h of ops.hosts) {
    expect(h.medianMs).toBe(6000);
    expect(h.p95Ms).toBe(6000);
    expect(h.completionRatio).toBeGreaterThanOrEqual(0);
    expect(h.completionRatio).toBeLessThanOrEqual(1);
  }

  // Leave the last phase unsealed so recovery must replay the suffix, too.
  appendFileSync(logPath, '{"id":"torn-tail","type":"research.change"');
  for (let restart = 0; restart < 2; restart++) {
    const copy = new StudioBus(options);
    copy.environments = structuredClone(hosts); // Runtime health is supplied afresh.
    expect(copy.journalPosition).toBe(bus.journalPosition);
    expect(copy.journalHealth).toMatchObject({ compactions: 5, recoveredTails: 1, compactionFailed: false });
    expect(readFileSync(logPath, "utf8")).not.toContain("torn-tail");
    expect(copy.boardCards()).toEqual(cards);
    expect(copy.researchDigests()).toEqual(digests);
    const snapshot = buildSnapshot(copy);
    expect(snapshot.approvals).toEqual(before.approvals);
    expect(snapshot.milestones).toEqual(before.milestones);
    expect(snapshot.board).toEqual(before.board);
    expect(snapshot.researchPulse).toEqual(before.researchPulse);
    for (const [i, host] of hosts.entries()) {
      expect(readCheckpoint(logPath, "." + host.environmentId, copy.journalPosition)).toEqual({ cursors: cursors[i] });
    }
    expect(JSON.stringify(snapshot)).not.toMatch(leak);
    const receipt = fleetSnapshot({
      ...snapshot,
      environments: hosts.map(h => ({ ...h, lastError: privateText, label: privateText })),
      agents: snapshot.agents.map(a => ({ ...a, name: privateText, task: privateText })),
    }, now);
    expect(receipt.opsTelemetry).toEqual({ ...ops, hosts: ops.hosts.map((h, i) => ({ ...h, label: "Host " + (i + 1) })) });
    expect(JSON.stringify(receipt)).not.toMatch(leak);
  }
});
