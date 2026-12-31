import type { Agent, Approval, LabState } from "@r2-t3/shared";
import { boardSummary, DEFAULT_FLEET, groupCards } from "@r2-t3/shared";
import { describe, expect, it } from "vitest";
import { readBot } from "../bots.ts";
import { castThreads } from "../office/cast.ts";
import { sampleMonitor } from "../office/sample.ts";
import { parseHost, type HostSample } from "./host.ts";
import { ABSENT, hudModel, since, uptime } from "./model.ts";
import { fresh } from "./useHost.ts";

const NOW = Date.parse("2026-12-30T21:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

const member = (id: string, kind: Agent["kind"], modelFamily: Agent["modelFamily"], change: Partial<Agent> = {}): Agent => ({
  id, kind, modelFamily, name: id, role: "", stationId: "code-bench", status: "working", task: "Writing tests",
  speech: null, threadId: null, computerStationId: null, updatedAt: ago(4), ...change,
});

function simulator(change: Partial<LabState> = {}): LabState {
  return {
    mode: "simulator", updatedAt: ago(1), stations: [], messages: [], milestones: [], approvals: [], computers: [], fleet: DEFAULT_FLEET,
    agents: [member("dot", "dot", "studio"), member("duet", "duet", "anthropic"),
      member("grok-bot", "grok-bot", "xai"), member("muse", "muse", "studio")],
    ...change,
  };
}

const monitor = (change: Partial<LabState> = {}): LabState => ({ ...sampleMonitor(NOW), mode: "t3-live", ...change });

const request = (id: string, agentId: string, minutes: number, change: Partial<Approval> = {}): Approval => ({
  id, agentId, stationId: "review-desk", title: "Run " + id, detail: "", command: "redacted", status: "pending",
  requestedAt: ago(minutes), resolvedAt: null, ...change,
});

const host: HostSample = {
  label: "Zamboni", cpus: 12, load: [.7, .5, .4], memory: { total: 64e9, free: 60e9 }, uptimeSeconds: 90_000, sampledAt: ago(0),
  receivedAt: NOW,
};

describe("sources", () => {
  it("labels everything from the simulator SIM, with or without a bus", () => {
    for (const link of ["local", "live"] as const) {
      const model = hudModel(simulator(), link);
      expect([model.feed, model.board.source, model.fleet.source, model.quotas.source]).toEqual(["SIM", "SIM", "SIM", "SIM"]);
    }
  });

  it("calls a dropped simulator bus STALE, while its made-up machine figures stay SIM", () => {
    const model = hudModel(simulator(), "reconnecting");
    expect([model.feed, model.board.source, model.fleet.source, model.quotas.source]).toEqual(["STALE", "STALE", "SIM", "SIM"]);
  });

  it("calls a monitor LIVE only while the stream and T3 are both healthy", () => {
    expect(hudModel(monitor(), "live").feed).toBe("LIVE");
    expect(hudModel(monitor(), "reconnecting").feed).toBe("STALE");
    expect(hudModel(monitor({ mode: "t3-degraded" }), "live").feed).toBe("STALE");
  });

  it("calls the combined readings STALE when any one host is not live", () => {
    const air = { environmentId: "a", label: "Air", status: "live" as const };
    const feed = (status: "live" | "degraded" | "stale") =>
      hudModel(monitor({ environments: [air, { environmentId: "b", label: "FSD", status }] }), "live").feed;
    expect([feed("live"), feed("stale"), feed("degraded")]).toEqual(["LIVE", "STALE", "STALE"]);
  });

  it("never passes simulator machine figures off as a monitor's", () => {
    const model = hudModel(monitor({ fleet: DEFAULT_FLEET }), "live");
    expect(model.fleet).toEqual({ source: "NOT REPORTED", value: null });
    expect(model.quotas).toEqual({ source: "NOT REPORTED", value: null });
    expect(model.board).toEqual({ source: "NOT REPORTED", value: null });
  });

  it("shows the serving host only with a reading, and names what has no source", () => {
    expect(hudModel(simulator(), "local").host).toEqual({ source: "NOT REPORTED", value: null });
    expect(hudModel(simulator(), "local", { host }).host).toEqual({ source: "HOST", value: host });
    expect(hudModel(monitor(), "live", { host }).host.source).toBe("HOST");
    expect(hudModel(simulator(), "local").absent).toEqual(["Tokens", "Cost", "CI", "PR", "Merge gate"]);
    expect(ABSENT).toHaveLength(5);
  });
});

describe("the simulator's crew", () => {
  it("lists the four bots with their work, model family and last recorded update", () => {
    const model = hudModel(simulator(), "local");
    expect(model.crew.map(({ name, status, model: family }) => [name, status, family])).toEqual([
      ["Dot", "Working", "Studio"], ["Claude", "Working", "Anthropic"], ["Grokbot", "Working", "xAI"], ["Muse", "Working", "Studio"],
    ]);
    expect(model.crew[0]).toMatchObject({ task: "Writing tests", updatedAt: ago(4) });
    expect(model.tally).toMatchObject({ working: 4, waiting: 0, blocked: 0 });
    expect(model).toMatchObject({ alerts: [], tone: "clear", kind: "crew", total: 4 });
  });

  it("follows a scene in the room without borrowing the record's time for it", () => {
    const state = simulator();
    const bots = [{ ...readBot(state, "dot"), task: "Launch a tiny rocket" }, readBot(state, "claude")];
    const [dot, claude] = hudModel(state, "local", { bots }).crew;
    expect(dot).toMatchObject({ task: "Launch a tiny rocket", updatedAt: null });
    expect(claude).toMatchObject({ task: "Writing tests", updatedAt: ago(4) });
  });

  it("does not invent a bot that never checked in", () => {
    const model = hudModel(simulator({ agents: [member("dot", "dot", "studio")] }), "local");
    expect(model.crew[1]).toMatchObject({ name: "Claude", state: "away", status: "Not checked in", task: "", model: "", updatedAt: null });
    expect(model.tally).toMatchObject({ working: 1, away: 3 });
    expect(model.alerts).toEqual([]);
  });

  it("raises one alert per waiting bot and finds the oldest request", () => {
    const state = simulator({ approvals: [
      request("push", "grok-bot", 3), request("deploy", "grok-bot", 9), request("old", "duet", 60, { status: "approved" }),
      request("hidden", "redacted", 90), request("outsider", "astra", 1),
    ] });
    const model = hudModel(state, "local");
    expect(model.approvals).toEqual({ depth: 3, oldestAt: ago(9), next: { title: "Run deploy", who: "Grokbot" } });
    expect(model.alerts.map((alert) => alert.text)).toEqual(["Grokbot needs your OK", "An unlisted agent needs your OK"]);
    expect(model.tally).toMatchObject({ working: 3, waiting: 2 });
    expect(model.crew[2]).toMatchObject({ state: "waiting", status: "Needs your OK" });
    expect(model.tone).toBe("waiting");
  });

  it("reports the latest card, and a decision only when one is on record", () => {
    const empty = hudModel(simulator(), "local").board.value!;
    expect(empty).toEqual({ cards: 0, latest: null, decision: null, seen: 0, projects: 0, reviewPending: 0 });
    const cards = groupCards("topic", ago(0));
    const board = hudModel(simulator({ board: boardSummary(cards) }), "local").board.value!;
    expect(board).toMatchObject({ cards: 2, latest: { stage: "Critique", owner: "Opus", hop: 2 }, decision: null, reviewPending: 0 });
    const waiting = hudModel(simulator({ board: boardSummary(cards.slice(0, 1)) }), "local").board.value!;
    expect(waiting).toMatchObject({ projects: 1, reviewPending: 1 });
    const decided = hudModel(simulator({ board: { count: 9, projects: [], recent: [
      { stage: "pitch", owner: "sol", hop: 0 }, { stage: "decision", owner: "astra", hop: 3 },
    ] } }), "local").board.value!;
    expect(decided).toMatchObject({ seen: 2, decision: { stage: "Decision", owner: "Astra", hop: 3 }, latest: { stage: "Pitch" } });
  });

  it("keeps a missing figure missing", () => {
    const [node] = structuredClone(DEFAULT_FLEET);
    Object.assign(node!, { thermalC: undefined, load: Number.NaN, quotas: { grok: 54 } });
    const model = hudModel(simulator({ fleet: [node!] }), "local");
    expect(model.fleet.value).toEqual([{ name: "Zamboni", load: null, headroom: 32, thermalC: null, worktrees: node!.worktrees }]);
    expect(model.quotas.value!.rows.map((row) => row.levels[0])).toEqual([54, null, null, null, null]);
  });
});

describe("a T3 monitor", () => {
  it("counts every thread while listing the seated four", () => {
    const state = monitor();
    const cast = castThreads(state);
    const model = hudModel(state, "live", { cast });
    expect(model).toMatchObject({ kind: "threads", total: 6 });
    expect(model.tally).toEqual({ working: 2, waiting: 1, blocked: 1, paused: 0, idle: 2, away: 0 });
    expect(model.crew.map((row) => row.name)).toEqual(cast.map(({ bot }) => bot.name));
    expect(model.alerts.map((alert) => alert.text)).toEqual(["Run the browser tests is blocked", "Review the release checklist needs approval"]);
    expect(model.tone).toBe("blocked");
  });

  it("words each alert like the row it belongs to", () => {
    const state = monitor({
      agents: [
        member("asks", "t3-thread", "openai", { status: "waiting", threadId: "asks" }),
        member("signs", "t3-thread", "openai", { status: "working", threadId: "signs" }),
        member("flow", "t3-thread", "openai", { status: "paused" }),
      ],
      approvals: [request("sign", "signs", 2), request("resume", "flow", 1)],
    });
    const model = hudModel(state, "live", { cast: castThreads(state) });
    expect(Object.fromEntries(model.crew.map((row) => [row.id, row.status])))
      .toEqual({ asks: "Needs input", signs: "Needs approval", flow: "Paused · Needs input" });
    expect(model.alerts.map((alert) => alert.text).sort()).toEqual(["asks needs input", "flow needs input", "signs needs approval"]);
  });

  it("lists history gaps and a repaired journal as notices that neither count nor color", () => {
    const quiet = monitor({ agents: [], approvals: [] });
    const journal = { bytes: 1, events: 1, compactions: 0, recoveredTails: 2, compactionFailed: false, overBudget: false };
    const model = hudModel({ ...quiet, historyGapAt: ago(5), journal }, "live");
    expect(model).toMatchObject({ count: 0, tone: "clear" });
    expect(model.alerts).toEqual([
      { kind: "journal", text: "Journal recovered from a damaged tail (2 total)", notice: true },
      { kind: "history", text: "Event history has a gap", notice: true },
    ]);
    const waiting = monitor({ historyGapAt: ago(5), journal, agents: [member("t", "t3-thread", "openai", { status: "waiting" })], approvals: [] });
    const busy = hudModel(waiting, "live");
    expect(busy).toMatchObject({ count: 1, tone: "waiting" });
    expect(busy.alerts.map((alert) => !!alert.notice)).toEqual([false, true, true]);
  });

  it("counts host, history and journal trouble once each", () => {
    const quiet = monitor({ agents: [], approvals: [] });
    expect(hudModel(quiet, "live").alerts).toEqual([]);
    const model = hudModel({
      ...quiet, historyGapAt: ago(5),
      environments: [
        { environmentId: "a", label: "Air", status: "live", historyGapAt: ago(5) },
        { environmentId: "b", label: "https://private.invalid", status: "stale", lastError: "Bearer canary" },
      ],
      journal: { bytes: 1, events: 1, compactions: 0, recoveredTails: 0, compactionFailed: false, overBudget: true },
    }, "live");
    expect(model.alerts).toEqual([
      { kind: "journal", text: "Journal exceeds its storage budget" },
      { kind: "host", text: "Host 2 is stale" },
      { kind: "history", text: "Air has a gap in its history", notice: true },
    ]);
    expect(model).toMatchObject({ count: 2, tone: "blocked" });
    expect(JSON.stringify(model)).not.toMatch(/private|canary/);
    expect(hudModel({ ...quiet, historyGapAt: ago(5) }, "live").alerts).toHaveLength(1);
  });

  it("explains a lost or unsynced feed without repeating the host's own alert", () => {
    const quiet = monitor({ agents: [], approvals: [] });
    expect(hudModel(quiet, "reconnecting").alerts).toEqual([{ kind: "link", text: "Studio Bus is reconnecting" }]);
    const degraded = { ...quiet, mode: "t3-degraded" as const };
    expect(hudModel(degraded, "live").alerts).toEqual([{ kind: "link", text: "T3 Code has not synced" }]);
    expect(hudModel({ ...degraded, environments: [{ environmentId: "a", label: "Air", status: "degraded" }] }, "live").alerts)
      .toEqual([{ kind: "host", text: "Air is degraded" }]);
  });
});

it("measures time since an update and never guesses at a bad timestamp", () => {
  expect([0, .5, 4, 90, 60 * 50].map((minutes) => since(ago(minutes), NOW))).toEqual(["0s", "30s", "4m", "1h", "2d"]);
  expect(since(ago(-2), NOW)).toBe("0s");
  expect([since(null, NOW), since("soon", NOW)]).toEqual(["—", "—"]);
  expect([uptime(59), uptime(3_700), uptime(772_276)]).toEqual(["0m", "1h 1m", "8d 22h"]);
});

it("accepts a complete host reading and nothing that only looks like one", () => {
  // The receive time is the browser's to add, never the server's.
  const { receivedAt: _, ...reading } = host;
  expect(parseHost({ ...host, token: "extra" })).toEqual(reading);
  expect(parseHost({ ...host, load: null })?.load).toBeNull();
  expect(parseHost({ ...host, memory: { total: 8e9, free: null } })?.memory).toEqual({ total: 8e9, free: null });
  for (const bad of [{ ...host, memory: { total: 8e9 } }, { ...host, memory: { total: 8e9, free: -1 } }, null, "<!doctype html>", {}, { ...host, cpus: 0 }, { ...host, load: [1, 2] }, { ...host, label: "" },
    { ...host, memory: { total: 1, free: 2 } }, { ...host, uptimeSeconds: "9" }, { ...host, sampledAt: "now" }]) {
    expect(parseHost(bad)).toBeNull();
  }
});

it("drops a host reading that has sat for more than two missed reads, by this browser's clock", () => {
  // The server's own timestamp plays no part, so a skewed clock cannot age or freshen a reading.
  const sample = { ...host, sampledAt: ago(600), receivedAt: NOW };
  expect([fresh(sample, NOW + 20_000), fresh(sample, NOW + 20_001), fresh(null, NOW)]).toEqual([sample, null, null]);
});
