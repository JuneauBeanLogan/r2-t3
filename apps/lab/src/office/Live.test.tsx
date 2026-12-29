import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Agent, Approval, LabState, ThreadMilestone } from "@r2-t3/shared";
import { castThreads } from "./cast.ts";
import { Activity, Threads } from "./Live.tsx";
import { selectedModel } from "./model.ts";
import { sampleMonitor } from "./sample.ts";

const at = "2026-12-28T12:00:00Z";
const agent: Agent = {
  id: "t3-thread_98dacf",
  threadId: "t3-thread_98dacf",
  kind: "t3-thread",
  modelFamily: "anthropic",
  name: "Thread 98DACF",
  role: "T3 thread",
  stationId: "review-desk",
  status: "working",
  task: "Running",
  speech: null,
  computerStationId: null,
  updatedAt: at,
};
const request: Approval = {
  id: "r1",
  agentId: agent.id,
  stationId: "review-desk",
  title: "Thread needs approval",
  detail: "Command",
  command: "private command",
  status: "pending",
  requestedAt: at,
  resolvedAt: null,
};
const event: ThreadMilestone = {
  id: "event1",
  source: "thread.needs_input",
  threadId: agent.threadId,
  projectId: null,
  workflowRunId: null,
  title: "Input requested",
  detail: "",
  at,
};
const state: LabState = {
  mode: "t3-live",
  stations: [],
  agents: [agent],
  approvals: [request],
  milestones: [event],
  messages: [],
  computers: [],
  fleet: [],
  updatedAt: at,
};

describe("T3 observer", () => {
  it("labels the current model on both views without attributing past activity to it", () => {
    const lab = { link: "local" as const, state: sampleMonitor() };
    const labels = lab.state.agents.map(selectedModel);
    expect(labels).toEqual(["Codex", "Claude", "Gemini", "GPT", "Claude", "Grok"]);
    for (const panel of [<Activity lab={lab} sample />, <Threads lab={lab} sample />]) {
      const html = renderToStaticMarkup(panel);
      expect(html).toMatch(/Run the browser tests.*?Blocked.*?Gemini/);
      expect(html.match(/Gemini/g)).toHaveLength(1);
      expect(html).not.toContain("Connected");
    }
  });

  it("only labels a model line when it agrees with the reported family", () => {
    expect(selectedModel({ ...agent, modelLine: "gemini" })).toBe("Anthropic");
    expect(selectedModel({ ...agent, modelFamily: "google" })).toBe("Google");
    expect(selectedModel({ ...agent, modelFamily: "studio" })).toBeUndefined();
    expect(selectedModel({ ...agent, modelFamily: "squad", modelLine: "gpt" })).toBeUndefined();
  });

  it("shows a pending card's context before expanding just its own history", () => {
    const other = { ...event, id: "another", threadId: "unrelated", title: "Other thread" };
    const lab = { link: "live" as const, state: { ...state, milestones: [other, event] } };
    const html = renderToStaticMarkup(<Activity lab={lab} />);
    const card = html.match(/<details>(.*?)<\/details>/)?.[1];
    expect(card).toMatch(/<summary>.*Awaiting approval.*Command.*<\/summary>.*Input requested/);
    expect(card).not.toMatch(/Other thread|private command|<button|<textarea/);
    expect(html).toContain("Other thread");
  });

  it("labels sample data on both panels without claiming a live session or a connection failure", () => {
    const lab = { link: "local" as const, state };
    for (const panel of [<Activity lab={lab} sample />, <Threads lab={lab} sample />]) {
      const html = renderToStaticMarkup(panel);
      expect(html).toContain("Sample data · Read only");
      expect(html).toContain(agent.name);
      expect(html).not.toMatch(/Respond in T3 Code|Updates interrupted|private command/);
    }
    const empty = { ...state, agents: [], milestones: [], approvals: [] };
    const html = renderToStaticMarkup(<Activity lab={{ ...lab, state: empty }} sample />);
    expect(html).toContain("No sample activity");
    expect(html).not.toMatch(/Connected to T3 Code|Waiting for T3 Code/);
  });

  it("offers a read-only snapshot when a blocked thread has no retained events", () => {
    const snapshot = { ...state, agents: [{ ...agent, status: "blocked" as const, task: "Thread turn failed" }], approvals: [], milestones: [] };
    const html = renderToStaticMarkup(<Activity lab={{ link: "live", state: snapshot }} />);
    expect(html).toMatch(/<summary>.*Thread turn failed.*<\/summary>.*No recent events for this thread/);
  });

  it("keeps pending requests visible and read-only without promoting an Anthropic thread to Claude", () => {
    const lab = {
      link: "live" as const,
      state: {
        ...state,
        agents: [{ ...agent, id: "dot", kind: "dot" as const, name: "Dot" }, agent],
        approvals: [request, { ...request, id: "r2", status: "expired" as const, title: "Old request" }],
      },
    };
    for (const panel of [<Activity lab={lab} />, <Threads lab={lab} />]) {
      const html = renderToStaticMarkup(panel);
      expect(html).toContain(agent.name);
      expect(html).toContain("Anthropic");
      expect(html).toContain("Awaiting approval");
      expect(html).toContain(request.detail);
      expect(html).toContain("Respond in T3 Code");
      expect(html).not.toMatch(/private command|Old request|Claude|Dot|<button|<textarea/);
    }
  });

  it("orders events by time and matches workflow events without a parent thread", () => {
    const workflow = { ...agent, id: "workflow_1", threadId: null, modelFamily: "studio" as const, name: "Workflow A9EDA9" };
    const newer = { ...event, id: "event2", threadId: null, workflowRunId: workflow.id, title: "Workflow paused", at: "2026-12-28T13:00:00Z" };
    const lab = { link: "live" as const, state: { ...state, agents: [agent, workflow], milestones: [event, newer] } };
    const html = renderToStaticMarkup(<Activity lab={lab} />);
    expect(html).toMatch(/Workflow paused.*Workflow A9EDA9.*Input requested.*Thread 98DACF/);
    expect(lab.state.milestones).toEqual([event, newer]);
  });

  it("shows snapshot work while waiting for the first event", () => {
    const lab = { link: "live" as const, state: { ...state, approvals: [], milestones: [] } };
    const html = renderToStaticMarkup(<Activity lab={lab} />);
    expect(html).toContain(agent.name);
    expect(html).toContain("Working");
    expect(html).not.toContain("New thread and workflow events");
  });

  it("does not join unrelated events on a redacted reference", () => {
    const lab = {
      link: "live" as const,
      state: {
        ...state,
        agents: [{ ...agent, threadId: "redacted" }],
        milestones: [{ ...event, threadId: "redacted" }],
      },
    };
    expect(renderToStaticMarkup(<Activity lab={lab} />)).toContain(event.title);
    expect(renderToStaticMarkup(<Threads lab={lab} />)).not.toContain(event.title);
  });

  it("keeps a workflow question distinct from an approval", () => {
    const lab = {
      link: "live" as const,
      state: {
        ...state,
        agents: [{ ...agent, name: "Workflow D0C45A", threadId: null, status: "waiting" as const }],
        approvals: [{ ...request, title: "Workflow needs input", detail: "" }],
        milestones: [],
      },
    };
    const html = renderToStaticMarkup(<Activity lab={lab} />);
    expect(html).toContain("Needs input");
    expect(html).not.toContain("Awaiting approval");
  });

  it("keeps paused workflows in attention with or without an open question", () => {
    const workflow = { ...agent, threadId: null, status: "paused" as const, name: "Workflow 98DACF" };
    for (const approvals of [[], [request]]) {
      const lab = { link: "live" as const, state: { ...state, agents: [workflow], approvals, milestones: [] } };
      const html = renderToStaticMarkup(<Activity lab={lab} />);
      expect(html).toContain("Needs attention <span>1</span>");
      expect(html).toContain(approvals.length ? "Paused · Needs input" : "Paused");
    }
  });

  it("keeps the last snapshot while either connection is stale, even for an unknown timestamp", () => {
    const snapshot = { ...state, agents: [{ ...agent, updatedAt: "invalid" }] };
    for (const lab of [
      { link: "live" as const, state: { ...snapshot, mode: "t3-degraded" as const } },
      { link: "reconnecting" as const, state: snapshot },
    ]) {
      const html = renderToStaticMarkup(<Activity lab={lab} />);
      expect(html).toContain("may be out of date");
      expect(html).toContain(agent.name);
      expect(html).toContain("Time unknown");
    }
  });
});

it("shows source and stale status across Activity, Threads and Office, including archived activity", () => {
  const fleet: LabState = {
    ...state,
    environments: [
      { environmentId: "a", label: "Air", status: "stale" },
      { environmentId: "b", label: "FSD", status: "live" },
    ],
    agents: [{ ...agent, environmentId: "a" }],
    milestones: [{ ...event, environmentId: "b", threadId: "archived" }],
  };
  const lab = { state: fleet, link: "live" as const };
  const activity = renderToStaticMarkup(<Activity lab={lab} />);
  expect(activity).toContain("FSD");
  expect(activity).toContain("Air (stale) · Thread 98DACF");
  expect(renderToStaticMarkup(<Threads lab={lab} />)).toContain("Air (stale) · Thread 98DACF");
  expect(castThreads(fleet)[0]?.bot.name).toBe("Air (stale) · Thread 98DACF");
});
