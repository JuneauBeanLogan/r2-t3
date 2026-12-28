import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LabState, StudioEvent } from "@r2-t3/shared";
import { mapMilestone, mapThreadSnapshot, type T3Milestone } from "@r2-t3/t3-adapter";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { StudioBus, TransitionError } from "../src/bus.ts";

const before = "2026-07-01T00:00:00.000Z";
const opened = "2026-07-01T00:00:01.000Z";
const after = "2026-07-01T00:00:02.000Z";

function row(threadId: string, status = "running", updatedAt = before) {
  return mapThreadSnapshot({ threadId, status, updatedAt }, "lab")[0]!;
}

const request: T3Milestone = {
  type: "thread.needs_input", id: "open", occurredAt: opened,
  threadId: "alpha", requestId: "r1", kind: "approval",
};

function deliver(bus: StudioBus, milestone: T3Milestone) {
  for (const event of mapMilestone(milestone, milestone.occurredAt, { environmentId: "lab" })) {
    bus.publish(event);
  }
}

describe("T3 reconciliation", () => {
  it("reports mode changes without fabricated telemetry, simulator events, or local controls", () => {
    const bus = new StudioBus({ mode: "t3-degraded" });
    expect(bus.snapshot()).toMatchObject({ fleet: [], computers: [], agents: [] });
    const modes: string[] = [];
    const unsubscribe = bus.subscribeMode((state) => modes.push(state.mode));
    bus.setMode("t3-live");
    bus.setMode("t3-live");
    bus.setMode("t3-degraded");
    unsubscribe();
    bus.setMode("t3-live");
    expect(modes).toEqual(["t3-live", "t3-degraded"]);
    expect(() => bus.setMode("simulator")).toThrow(TransitionError);
    expect(() => bus.publish({ type: "agent.message", source: "simulator", agentId: "dot", text: "demo" }))
      .toThrow(TransitionError);

    deliver(bus, request);
    const state = bus.snapshot();
    const agentId = state.agents[0]!.id;
    const approvalId = state.approvals[0]!.id;
    expect(state.agents[0]?.modelFamily).toBe("studio");
    expect(() => bus.nudge(agentId, "redirect")).toThrow(/read-only/);
    expect(() => bus.publish({ type: "approval.resolved", approvalId, decision: "approve" })).toThrow(/read-only/);
    expect(() => bus.publish({ type: "agent.message", source: "dot", agentId, text: "fake" })).toThrow(/read-only/);
    expect(bus.snapshot()).toEqual(state);
  });

  it("keeps the last listed model through milestones and clears it on a newer unknown selection", () => {
    const dir = mkdtempSync(join(tmpdir(), "r2-t3-model-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const opts = { logPath: join(dir, "events.jsonl"), mode: "t3-live" } as const;
    const bus = new StudioBus(opts);
    const selection = (model: string, updatedAt: string) =>
      mapThreadSnapshot({ threadId: "alpha", status: "running", model, updatedAt }, "lab");
    bus.reconcileThreads(selection("gemini-3", before));
    deliver(bus, request);
    bus.reconcileThreads(selection("claude-opus", before));
    expect(bus.snapshot().agents[0]).toMatchObject({
      status: "waiting", modelFamily: "google", modelLine: "gemini",
    });
    const restarted = new StudioBus(opts);
    expect(restarted.snapshot()).toEqual(bus.snapshot());
    restarted.reconcileThreads(selection("private-model", after));
    expect(restarted.snapshot().agents[0]).toMatchObject({ status: "working", modelFamily: "studio" });
    expect(restarted.snapshot().agents[0]).not.toHaveProperty("modelLine");
    expect(new StudioBus(opts).snapshot()).toEqual(restarted.snapshot());
  });

  it.each([false, true])("updates only the selected model behind a newer request (legacy row: %s)", (legacy) => {
    const dir = mkdtempSync(join(tmpdir(), "r2-t3-late-model-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const opts = { logPath: join(dir, "events.jsonl"), mode: "t3-live" } as const;
    const first = new StudioBus(opts);
    if (legacy) {
      // Journals from before model lines recorded the family alone.
      const prior = row("alpha");
      prior.id = "legacy-row";
      prior.payload.modelFamily = "google";
      first.reconcileThreads([prior]);
    }
    deliver(first, request);
    const bus = new StudioBus(opts);
    const list = (model: string, updatedAt: string) =>
      bus.reconcileThreads(mapThreadSnapshot({ threadId: "alpha", model, status: "running", updatedAt }, "lab"));
    list("gemini-3", before);
    expect(bus.snapshot().agents[0]).toMatchObject({ modelLine: "gemini", status: "waiting", updatedAt: opened });
    list("claude-opus", "2026-07-01T00:00:00.500Z");
    expect(bus.snapshot().agents[0]?.modelLine).toBe("claude");
    list("private-model", "2026-07-01T00:00:00.750Z");
    list("gpt-5", "2026-07-01T00:00:00.250Z");
    const state = bus.snapshot();
    expect(state.agents[0]).toMatchObject({ modelFamily: "studio", status: "waiting", updatedAt: opened });
    expect(state.agents[0]).not.toHaveProperty("modelLine");
    expect(state.approvals[0]?.status).toBe("pending");
    expect(new StudioBus(opts).snapshot()).toEqual(state);
  });

  it("rejects incomplete rows before mutation and delivers all new IDs with one final projection", () => {
    const bus = new StudioBus({ mode: "t3-live" });
    const first = row("alpha");
    const second = row("beta");
    const third = row("gamma");
    bus.reconcileThreads([first]);
    expect(() => bus.reconcileThreads([second, second])).toThrow(TransitionError);
    expect(bus.snapshot().agents.map((agent) => agent.id)).toEqual([first.payload.agentId]);

    const events: string[] = [];
    const views = new Set<LabState>();
    const stop = bus.subscribeEvent((event, getSnapshot) => {
      events.push(event.id);
      views.add(getSnapshot());
    });
    const listener = vi.fn();
    bus.subscribe(listener);
    bus.reconcileThreads([second, third]);
    bus.reconcileThreads([second, third]);
    expect(events).toEqual([second.id, third.id]);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(views.size).toBe(1);
    expect(listener.mock.calls[0]?.[1]).toBe([...views][0]);
    expect([...views][0]?.agents.map((agent) => agent.id))
      .toEqual([second.payload.agentId, third.payload.agentId]);
    stop();
    bus.reconcileThreads([first, second, third, row("delta")]);
    expect(events).toHaveLength(2);
  });

  it("hides absent threads and approvals while preserving workflows, custom agents and durable dedupe", () => {
    const dir = mkdtempSync(join(tmpdir(), "r2-t3-threads-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const opts = { logPath: join(dir, "events.jsonl"), mode: "t3-degraded" } as const;
    const bus = new StudioBus(opts);
    const active = row("alpha", "waiting", opened);
    bus.reconcileThreads([active]);
    deliver(bus, request);
    deliver(bus, { type: "workflow.run_started", id: "workflow", workflowRunId: "w", occurredAt: opened });
    bus.publish({ type: "agent.state", source: "dot", agentId: "dot", kind: "dot", stationId: "code-bench", status: "working" });
    const connected = bus.snapshot();
    expect(connected.agents).toHaveLength(3);
    expect(connected.approvals).toHaveLength(1);
    const listener = vi.fn();
    bus.subscribeMode(listener);
    bus.reconcileThreads([]);
    bus.reconcileThreads([]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(bus.snapshot().agents.map((agent) => agent.kind)).toEqual(["t3-thread", "dot"]);
    expect(bus.snapshot().approvals).toEqual([]);
    // An offline restart cannot rely on a fresh full scan to hide the old approval.
    expect(new StudioBus(opts).snapshot()).toEqual(bus.snapshot());
    bus.reconcileThreads([active]);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(bus.snapshot()).toEqual(connected);

    const restarted = new StudioBus(opts);
    expect(restarted.snapshot()).toEqual(connected);
    const emitted = vi.fn();
    restarted.subscribeEvent(emitted);
    restarted.reconcileThreads([]);
    restarted.reconcileThreads([active]);
    expect(restarted.snapshot()).toEqual(connected);
    expect(emitted).not.toHaveBeenCalled();
  });

  it("ignores stale snapshots and retires a missed resolution only on newer non-waiting evidence", () => {
    const bus = new StudioBus({ mode: "t3-live" });
    const events: StudioEvent[] = [];
    bus.subscribeEvent((event) => events.push(event));
    deliver(bus, request);
    bus.reconcileThreads([row("alpha", "running", "2026-06-30T16:00:00-08:00")]);
    expect(bus.snapshot().agents[0]?.status).toBe("waiting");
    expect(bus.snapshot().updatedAt).toBe(opened);
    expect(bus.snapshot().approvals[0]?.status).toBe("pending");
    bus.reconcileThreads([row("alpha", "waiting", "2026-07-01T00:00:01.500Z")]);
    expect(bus.snapshot().approvals[0]?.status).toBe("pending");
    bus.reconcileThreads([row("alpha", "running", after)]);
    bus.reconcileThreads([row("alpha", "running", after)]);
    expect(bus.snapshot().approvals[0]).toMatchObject({ status: "neutral", resolvedAt: after });
    expect(bus.snapshot().agents[0]?.status).toBe("working");
    const resolutions = events.filter((event) => event.type === "approval.resolved");
    expect(resolutions).toHaveLength(1);
    expect(resolutions[0]?.payload).not.toHaveProperty("decision");
  });

  it.each([true, false])("refines a list inference after restart, even if the request arrived late (%s)", (late) => {
    const dir = mkdtempSync(join(tmpdir(), "r2-t3-delayed-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const opts = { mode: "t3-live", logPath: join(dir, "events.jsonl") } as const;
    const bus = new StudioBus(opts);
    if (!late) deliver(bus, request);
    bus.reconcileThreads([row("alpha", "running", after)]);
    if (late) deliver(bus, request);
    expect(bus.snapshot().approvals[0]).toMatchObject({ status: "neutral", resolvedAt: after });

    const resumed = new StudioBus(opts);
    const occurredAt = "2026-07-01T00:00:01.500Z";
    const expired = { ...request, type: "thread.input_resolved", id: "close", occurredAt, resolution: "expired" } as const;
    deliver(resumed, expired);
    deliver(resumed, { ...expired, id: "conflicting-close", resolution: "cancelled" });
    expect(resumed.snapshot().approvals).toMatchObject([{ status: "expired", resolvedAt: occurredAt }]);
    expect(resumed.snapshot().agents).toMatchObject([{ status: "working", updatedAt: after }]);
    expect(new StudioBus(opts).snapshot()).toEqual(resumed.snapshot());
  });

  it("keeps a late, same-instant request from restoring an expired wait", () => {
    const bus = new StudioBus({ mode: "t3-live" });
    deliver(bus, { ...request, type: "thread.input_resolved", id: "close", resolution: "expired" });
    deliver(bus, request);
    expect(bus.snapshot().agents).toMatchObject([{ status: "idle" }]);
    expect(bus.snapshot().approvals).toMatchObject([{ status: "expired" }]);
    deliver(bus, { ...request, id: "other-open", requestId: "other" });
    expect(bus.snapshot().agents).toMatchObject([{ status: "waiting" }]);
    expect(bus.snapshot().approvals).toMatchObject([{ status: "expired" }, { status: "pending" }]);
  });

  it("does not reopen expired requests when polling and webhooks arrive out of order", () => {
    const bus = new StudioBus({ mode: "t3-live" });
    const closed: T3Milestone = {
      ...request, type: "thread.input_resolved", id: "close", occurredAt: after, resolution: "expired",
    };
    deliver(bus, closed);
    deliver(bus, request);
    deliver(bus, { ...request, id: "another-delivery" });
    deliver(bus, closed);
    const state = bus.snapshot();
    expect(state.approvals).toHaveLength(1);
    expect(state.approvals[0]).toMatchObject({ status: "expired", requestedAt: opened, resolvedAt: after });
    expect(state.agents[0]).toMatchObject({ status: "idle", updatedAt: after });
    expect(state.updatedAt).toBe(after);
  });

  it("keeps the first explicit resolution even if its outcome is neutral", () => {
    const bus = new StudioBus({ mode: "t3-live" });
    deliver(bus, request);
    const closed = { ...request, type: "thread.input_resolved", id: "close", occurredAt: after } as const;
    deliver(bus, { ...closed, resolution: "resolved" });
    bus.reconcileThreads([row("alpha", "running", after)]);
    deliver(bus, { ...closed, id: "conflicting-close", resolution: "expired" });
    expect(bus.snapshot().approvals).toMatchObject([{ status: "neutral", resolvedAt: after }]);
  });

  it("preserves background work over a late turn-settled event at the same instant", () => {
    const bus = new StudioBus({ mode: "t3-live" });
    const background = mapThreadSnapshot({
      threadId: "alpha", status: "waiting", updatedAt: opened,
      waitingForInput: false, blockedOnThreadWait: true,
    }, "lab")[0]!;
    bus.reconcileThreads([background, row("beta")]);
    deliver(bus, {
      id: "turn", type: "thread.run_settled", threadId: "alpha",
      occurredAt: opened, outcome: "completed",
    });
    bus.publishBatch([background]);
    expect(bus.snapshot().agents.map((agent) => agent.status)).toEqual(["working", "working"]);
    bus.reconcileThreads([row("beta")]);
    expect(bus.snapshot().agents).toHaveLength(1);
    bus.publishBatch([background]);
    expect(bus.snapshot().agents).toHaveLength(2);
  });

  it("retains milestone-only workflow step requests excluded from T3 thread lists", () => {
    const bus = new StudioBus({ mode: "t3-live" });
    deliver(bus, { ...request, workflowRunId: "workflow-step" });
    bus.reconcileThreads([]);
    expect(bus.snapshot().approvals[0]?.status).toBe("pending");
    expect(bus.snapshot().agents[0]?.status).toBe("waiting");
  });

  it.each([true, false])("cancels outstanding workflow questions on run end (reversed=%s)", (reversed) => {
    const bus = new StudioBus({ mode: "t3-live" });
    const steps: T3Milestone[] = [
      { type: "workflow.needs_input", workflowRunId: "w", step: "check", id: "question", occurredAt: opened },
      { type: "workflow.run_ended", workflowRunId: "w", outcome: "completed", id: "done", occurredAt: after },
    ];
    for (const step of reversed ? steps.reverse() : steps) deliver(bus, step);
    expect(bus.snapshot().approvals[0]).toMatchObject({ status: "cancelled", resolvedAt: after });
    expect(bus.snapshot().agents[0]?.status).toBe("idle");
  });

  it.each(["2026-07-01T00:00:01.500Z", after])("accepts a delayed workflow answer at %s without restarting the run", (occurredAt) => {
    const bus = new StudioBus({ mode: "t3-live" });
    const question = {
      type: "workflow.needs_input", workflowRunId: "w", step: "check", id: "question", occurredAt: opened,
    } as const;
    deliver(bus, question);
    deliver(bus, { type: "workflow.run_ended", workflowRunId: "w", outcome: "completed", id: "done", occurredAt: after });
    expect(bus.snapshot().approvals[0]?.status).toBe("cancelled");
    deliver(bus, { ...question, type: "workflow.input_resolved", id: "answer", resolution: "answered", occurredAt });
    expect(bus.snapshot().approvals).toMatchObject([{ status: "neutral", resolvedAt: occurredAt }]);
    expect(bus.snapshot().agents).toMatchObject([{ status: "idle", updatedAt: after }]);
  });

  it("tracks manual pauses separately from multiple workflow questions across restarts", () => {
    const dir = mkdtempSync(join(tmpdir(), "r2-t3-paused-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const options = { mode: "t3-live", logPath: join(dir, "events.jsonl") } as const;
    const bus = new StudioBus(options);
    const question = {
      type: "workflow.needs_input", workflowRunId: "w", step: "one", id: "first", occurredAt: before,
    } as const;
    deliver(bus, question);
    deliver(bus, { ...question, step: "two", id: "second" });
    const answer = { ...question, type: "workflow.input_resolved", resolution: "answered" } as const;
    deliver(bus, { ...answer, id: "answer1", occurredAt: opened });
    expect(bus.snapshot().agents).toMatchObject([{ status: "waiting" }]);
    deliver(bus, { type: "workflow.run_paused", workflowRunId: "w", id: "pause", occurredAt: opened });
    deliver(bus, { ...answer, step: "two", id: "answer2", occurredAt: after });
    expect(bus.snapshot().approvals.map((a) => a.status)).toEqual(["neutral", "neutral"]);
    expect(bus.snapshot().agents).toMatchObject([{ status: "paused", task: "Workflow paused" }]);
    const replay = new StudioBus(options);
    expect(replay.snapshot()).toEqual(bus.snapshot());
    deliver(replay, {
      type: "workflow.run_resumed", workflowRunId: "w", id: "resume", occurredAt: "2026-07-01T00:00:03.000Z",
    });
    deliver(replay, { type: "workflow.run_paused", workflowRunId: "w", id: "old-pause", occurredAt: before });
    expect(replay.snapshot().agents).toMatchObject([{ status: "working" }]);
    deliver(replay, { ...question, step: "three", id: "late-question", occurredAt: after });
    expect(replay.snapshot().agents).toMatchObject([{ status: "waiting" }]);
  });

  it("never displays late requests as pending after a newer authoritative non-waiting row", () => {
    const bus = new StudioBus({ mode: "t3-live" });
    bus.reconcileThreads([row("alpha", "running", after)]);
    deliver(bus, request);
    expect(bus.snapshot().approvals[0]).toMatchObject({ status: "neutral", resolvedAt: after });
    expect(bus.snapshot().agents[0]?.status).toBe("working");
  });
});
