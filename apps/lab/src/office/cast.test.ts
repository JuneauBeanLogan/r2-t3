import { describe, expect, it } from "vitest";
import type { Agent, Approval, LabState } from "@r2-t3/shared";
import { BOT_IDS } from "../bots.ts";
import { castThreads } from "./cast.ts";

const at = "2026-12-28T12:00:00Z";

function thread(id: string, status: Agent["status"] = "working"): Agent {
  return {
    id, threadId: id, kind: "t3-thread", name: "Thread " + id, role: "T3 thread",
    modelFamily: "google", status, stationId: "code-bench", updatedAt: at,
    task: "Private task", speech: "Private transcript", computerStationId: null,
  };
}

function pending(agentId: string): Approval {
  return {
    id: "request-" + agentId, agentId, title: "Private request", detail: "Private details",
    command: "Private command", stationId: "review-desk", status: "pending", requestedAt: at, resolvedAt: null,
  };
}

function snapshot(agents: Agent[], approvals: Approval[] = []): LabState {
  return {
    mode: "t3-live", updatedAt: at, agents, approvals,
    stations: [], computers: [], messages: [], milestones: [], fleet: [],
  };
}

describe("T3 office cast", () => {
  it("only represents visible T3 rows and leaves empty desks vacant", () => {
    const other: Agent = { ...thread("dot"), kind: "dot" };
    expect(castThreads(snapshot([other]))).toEqual([]);
    const actor = thread("one");
    const cast = castThreads(snapshot([other, actor, actor]));
    expect(cast).toHaveLength(1);
    expect(cast[0]?.agent).toBe(actor);
    expect(cast[0]?.bot).toMatchObject({ name: actor.name, mood: "working", zone: "desk", label: "Running" });
  });

  it("prioritizes human input, failures and paused workflows ahead of active and idle threads", () => {
    const workflow = { ...thread("workflow", "paused"), threadId: null };
    const rows = [thread("idle", "idle"), thread("running"), workflow, thread("failed", "blocked"),
      thread("question", "waiting"), thread("approval")];
    const state = snapshot(rows, [pending("approval"), { ...pending("idle"), status: "neutral" }]);
    const cast = castThreads(state);
    expect(cast.map(({ agent, bot }) => [agent.id, bot.label, bot.zone])).toEqual([
      ["question", "Needs input", "table"],
      ["approval", "Needs approval", "table"],
      ["failed", "Blocked", "board"],
      ["workflow", "Paused", "desk"],
    ]);
    expect(cast.map(({ bot }) => bot.id)).toEqual(BOT_IDS);
    expect(state.agents[0]?.id).toBe("idle");
    expect(castThreads(snapshot(rows.slice(0, 2))).map(({ bot }) => bot.label)).toEqual(["Running", "Idle"]);
  });

  it("keeps a paused workflow paused and never presents its question as an approval", () => {
    const workflow = { ...thread("run", "paused"), threadId: null };
    const cast = castThreads(snapshot([workflow], [pending("run")]));
    expect(cast[0]?.bot).toMatchObject({ mood: "paused", role: "T3 workflow", label: "Paused · Needs input" });
  });

  it("reserves returning slots before placing new arrivals and drops stale metadata", () => {
    const before = castThreads(snapshot(["a", "b", "c", "d"].map((id) => thread(id))));
    const changed = { ...thread("a"), name: "Renamed", updatedAt: "2026-12-28T13:00:00Z" };
    const next = castThreads(snapshot([thread("new", "waiting"), thread("d"), thread("b"), changed]), before);
    expect(next.map(({ bot }) => bot.id)).toEqual(["grokbot", "dot", "muse", "claude"]);
    expect(next[1]?.bot.name).toBe("Renamed");
    expect(before[0]?.bot.name).toBe("Thread a");
    expect(castThreads(snapshot([]), next)).toEqual([]);
  });

  it("uses the newest rows within a priority, retaining existing assignments on ties", () => {
    const before = castThreads(snapshot(["a", "b", "c", "d"].map((id) => thread(id))));
    const all = ["e", "a", "b", "c", "d"].map((id) => thread(id));
    expect(castThreads(snapshot(all), before)).toEqual(before);
    const newer = { ...thread("e"), updatedAt: "2026-12-28T12:01:00Z" };
    const after = castThreads(snapshot([newer, ...all.slice(1)]), before);
    expect(after.map(({ agent }) => agent.id)).toEqual(["e", "a", "b", "c"]);
    expect(after[0]?.bot.id).toBe("muse");
  });

  it("uses characters only as visual slots and keeps private payloads out of bot text", () => {
    const state = snapshot([thread("one"), thread("two")], [pending("one")]);
    const cast = castThreads(state);
    expect(cast[1]?.bot.id).toBe("claude");
    expect(cast[1]?.agent.modelFamily).toBe("google");
    expect(cast[1]?.bot.threadLook).toBe("generic");
    expect(JSON.stringify(cast.map(({ bot }) => bot))).not.toMatch(/Private|Claude|Anthropic/);
  });

  it("follows a verified model selection instead of borrowing a character from the seat", () => {
    const gemini = { ...thread("gem"), modelLine: "gemini" as const };
    const other = thread("other", "waiting");
    const cast = castThreads(snapshot([other, gemini]));
    expect(cast[1]?.bot).toMatchObject({ id: "claude", threadLook: "gemini" });
    const changed = { ...gemini, modelFamily: "openai" as const, modelLine: "codex" as const };
    const next = castThreads(snapshot([changed, other]), cast);
    expect(next[1]?.bot).toMatchObject({ id: "claude", threadLook: "codex" });
    expect(castThreads(snapshot([{ ...gemini, modelFamily: "xai" }]))[0]?.bot.threadLook).toBe("generic");
  });

  it("reserves exactly one seat by thread ID, then returns it when the thread is gone", () => {
    const urgent = ["a", "b", "c", "d"].map((id) => thread(id, "waiting"));
    const watched = thread("fifth", "idle");
    const first = castThreads(snapshot([...urgent, watched]), [], watched.id);
    expect(first.map(({ agent }) => agent.id)).toEqual(["fifth", "a", "b", "c"]);
    const next = castThreads(snapshot([...urgent, { ...watched, status: "working" }]), first, watched.id);
    expect(next[0]?.bot).toMatchObject({ id: first[0]?.bot.id, mood: "working" });
    const gone = castThreads(snapshot(urgent), next, watched.id);
    expect(gone.map(({ agent }) => agent.id)).toEqual(["a", "b", "c", "d"]);
  });
});
