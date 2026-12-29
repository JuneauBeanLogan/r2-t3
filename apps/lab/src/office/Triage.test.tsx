import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { LabState } from "@r2-t3/shared";
import { Activity, Threads, triageQueue } from "./Live.tsx";
import { copyThreadReference, threadReference, Triage } from "./Triage.tsx";
import { sampleMonitor } from "./sample.ts";

function fleet(): LabState {
  const state = sampleMonitor(Date.UTC(2026, 11, 29));
  state.mode = "t3-live";
  state.environments = [
    { environmentId: "a", label: "Air", status: "live" },
    { environmentId: "b", label: "FSD", status: "stale", lastError: "Bearer private-value" },
    { environmentId: "c", label: "Egghead", status: "degraded" },
    { environmentId: "d", label: "Rushbox", status: "live" },
    { environmentId: "e", label: "Slapshot", status: "live" },
    { environmentId: "f", label: "Zamboni", status: "live" },
  ];
  for (const row of [...state.agents, ...state.milestones]) {
    row.environmentId = row.threadId === "layout" ? "b" : row.threadId === "docs" ? "d" : "a";
  }
  state.journal = { bytes: 123, events: 2, compactions: 1, recoveredTails: 2, overBudget: true, compactionFailed: false };
  return state;
}

it("filters both lists by host, retaining archived activity without mutating the feed", () => {
  const state = fleet();
  state.agents = state.agents.filter(a => a.id !== "docs");
  const original = structuredClone(state);
  const selected = triageQueue(state, "b");
  expect(selected.threads.map(t => t.agent.id)).toEqual(["layout"]);
  expect(selected.activity.map(a => a.event.environmentId)).toEqual(["b", "b"]);
  expect(triageQueue(state, "d").activity[0]?.label).toBe("Rushbox");
  expect(triageQueue(state, "missing").threads).toHaveLength(5);
  expect(state).toEqual(original);
});

it("prioritizes pending and failed turns, counts each host outage once and keeps global warnings", () => {
  const state = fleet();
  state.agents[0]!.status = "working";
  const queue = triageQueue(state, undefined, true);
  expect(queue.threads.map(t => t.agent.id)).toEqual(["release", "build", "layout"]);
  expect([...queue.counts.values()]).toEqual([2, 1, 1, 0, 0, 0]);
  expect(queue.activity.some(a => a.event.threadId === "docs")).toBe(false);
  expect(triageQueue(state, "a", true).threads.map(t => t.agent.id)).toEqual(["release", "build"]);
  expect(triageQueue(state, "d", true).threads).toEqual([]);
  expect(triageQueue(state, "d", true).warnings).toHaveLength(2);
});

it("renders six host pills, warnings and healthy activity without exposing diagnostics or endpoints", () => {
  const state = fleet();
  state.environments![4]!.label = "https://private.example/mcp?token=hidden";
  state.environments![5]!.environmentId = "private-id";
  const lab = { state, link: "live" as const };
  for (const panel of [<Activity lab={lab} />, <Threads lab={lab} />]) {
    const html = renderToStaticMarkup(panel);
    expect(html.match(/data-health=/g)).toHaveLength(6);
    expect(html).toContain("All <b>6</b>");
    expect(html).toContain("Air · Review the release checklist");
    expect(html).toContain("FSD · stale");
    expect(html).toContain("Egghead · degraded");
    expect(html).toContain("exceeds its storage budget");
    expect(html).toContain("damaged tail");
    expect(html).not.toMatch(/private|Bearer|https:|token=|<a |<form|<textarea/);
  }
  expect(renderToStaticMarkup(<Activity lab={lab} />)).toContain("Thread turn completed");
});

it("shows alerts even before a host supplies its first row", () => {
  const state = { ...fleet(), agents: [], approvals: [], milestones: [] };
  const html = renderToStaticMarkup(<Activity lab={{ state, link: "live" }} />);
  expect(html).toContain("Waiting for first sync");
  expect(html).toContain("damaged tail");
  expect(html).toContain("Filter by host");
});

it("keeps single-host and browser sample views free of fleet controls", () => {
  for (const mode of ["simulator", "t3-live"] as const) {
    const state = { ...sampleMonitor(0), mode };
    const lab = { state, link: "live" as const };
    for (const panel of [<Activity lab={lab} />, <Threads lab={lab} />]) {
      expect(renderToStaticMarkup(panel)).not.toMatch(/Filter by host|Copy thread reference|triage-notice/);
    }
  }
});

it("offers clipboard references only for opaque T3 thread identities", () => {
  const id = "t3-thread_" + "a".repeat(32);
  expect(threadReference(id)).toBe("t3-thread://" + "a".repeat(32));
  for (const bad of [null, "redacted", "https://private.example", id + "?token=secret", id + "\n", "t3-workflow_" + "a".repeat(32)]) {
    expect(threadReference(bad)).toBeNull();
  }
  const state = fleet();
  state.agents[0]!.id = state.agents[0]!.threadId = id;
  const html = renderToStaticMarkup(<Threads lab={{ state, link: "live" }} />);
  expect(html).toContain("Copy thread reference");
  expect(html).not.toMatch(/href=|private-value|<form|<textarea/);
});

it("copies only an opaque reference and offers manual selection if clipboard access fails", async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("unavailable"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  try {
    const id = "t3-thread_" + "b".repeat(32);
    expect(await copyThreadReference("https://private.example")).toBeUndefined();
    expect(writeText).not.toHaveBeenCalled();
    expect(await copyThreadReference(id)).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("t3-thread://" + "b".repeat(32));
    expect(await copyThreadReference(id)).toBe("manual");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("keeps a mismatched event out of a different host's thread detail", () => {
  const state = fleet();
  state.milestones[0]!.environmentId = "d";
  const queue = triageQueue(state, "a");
  expect(queue.threads[0]?.events.some(e => e.id === state.milestones[0]!.id)).toBe(false);
});

it("keeps fleet outages and journal alerts visible with a healthy host selected", () => {
  const queue = triageQueue(fleet(), "a", true);
  const html = renderToStaticMarkup(<Triage {...queue} only disconnected={false} select={() => {}} toggle={() => {}} />);
  expect(html).toContain("FSD · stale");
  expect(html).toContain("Egghead · degraded");
  expect(html).toContain("exceeds its storage budget");
  expect(html).toContain("damaged tail");
  expect(html).not.toContain("private-value");
});
