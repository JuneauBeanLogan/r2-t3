import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { analyzeOps, type ThreadMilestone } from "@r2-t3/shared";
import { mapMilestone } from "@r2-t3/t3-adapter";
import { StudioBus } from "../src/bus.ts";

function row(second: number, changes: Partial<ThreadMilestone> = {}): ThreadMilestone {
  return {
    id: String(second), threadId: "private", projectId: null, workflowRunId: null,
    at: new Date(second * 1000).toISOString(), title: "private", detail: "private",
    source: "thread.run_settled", outcome: "failed", ...changes,
  };
}

it("leaves missing intervals and unclassified outcomes unknown", () => {
  expect(analyzeOps({ milestones: [] })).toMatchObject({ hosts: [], hints: [] });
  expect(analyzeOps({ milestones: [row(0, { outcome: undefined, title: "Thread turn failed" })] }).hosts[0])
    .toMatchObject({ medianMs: null, p95Ms: null, completionRatio: null, errors: 0 });
});

it("sorts a copy, ignores invalid clocks, includes ties and uses nearest-rank p95", () => {
  const milestones = [row(9), row(0), row(2), row(2), row(5), row(99, { at: "invalid" })];
  const result = analyzeOps({ milestones });
  expect(result.hosts[0]).toMatchObject({ medianMs: 2500, p95Ms: 4000, errors: 5 });
  expect(milestones[0]?.id).toBe("9");
  expect(analyzeOps({ milestones: milestones.slice().reverse() })).toEqual(result);
});

it("counts excess failures per conversation and resets on successful turns", () => {
  const milestones = [row(0), row(1, { threadId: "other" }), row(2), row(3, { outcome: "completed" }),
    row(4, { outcome: "completed" }), row(5)];
  const { hosts, signals } = analyzeOps({ milestones });
  expect(signals["retry-loop"]).toBe(1);
  expect(hosts[0]).toMatchObject({ completed: 2, errors: 4, completionRatio: 1 / 3 });
});

it("isolates hosts and workflow identities even with matching references", () => {
  const milestones = [row(0, { environmentId: "a" }), row(1, { environmentId: "b" }),
    row(2, { environmentId: "a", threadId: null, workflowRunId: "private" })];
  const result = analyzeOps({ milestones });
  expect(result.signals["retry-loop"]).toBe(0);
  expect(result.hosts.map(h => h.medianMs)).toEqual([2000, null]);
});

it("ranks degraded retries, approval holds and compaction pressure before quota", () => {
  const hold = { source: "thread.needs_input" };
  const result = analyzeOps({
    environments: [{ environmentId: "a", label: "air", status: "degraded" }],
    milestones: [row(0), row(1), row(2, hold), row(3, hold), row(4, { source: "quota.wait" })],
    journal: { bytes: 5, events: 10, overBudget: true, compactions: 3, recoveredTails: 0, compactionFailed: false },
  });
  expect(result.signals).toEqual({ "retry-loop": 1, "stale-hold": 1, "compaction-churn": 1, "quota-wait": 1 });
  expect(result.hints).toHaveLength(3);
  expect(result.hints.join(" ")).toMatch(/Pause retries.*approvals.*disk/);
  expect(result.hosts[0]).toMatchObject({ label: "Air", stalls: 3 });
});

it("bounds repeated identical kinds and never groups unrelated anonymous events", () => {
  const milestones = Array.from({ length: 1000 }, (_, i) => row(i, { source: "private" }));
  expect(analyzeOps({ milestones }).signals["retry-loop"]).toBe(79);
  expect(analyzeOps({ milestones: milestones.map(m => ({ ...m, threadId: null })) }).signals["retry-loop"]).toBe(0);
});

it("retains structured outcomes across adapter, bus and journal replay", () => {
  const dir = mkdtempSync(join(tmpdir(), "ops-replay-"));
  try {
    const options = { logPath: join(dir, "events"), mode: "t3-live" as const };
    const bus = new StudioBus(options);
    for (const [i, outcome] of ["failed", "failed", "completed"].entries()) {
      bus.publishBatch(mapMilestone({ type: "thread.run_settled", occurredAt: row(i).at,
        id: String(i), threadId: "private", outcome, summary: "private" }));
    }
    const ops = bus.snapshot().opsTelemetry;
    expect(ops?.hosts[0]).toMatchObject({ errors: 2, completed: 1, signals: { "retry-loop": 1 } });
    expect(new StudioBus(options).snapshot().opsTelemetry).toEqual(ops);
    expect(JSON.stringify(ops)).not.toMatch(/private|t3-thread|1970/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
