import { describe, expect, it } from "vitest";
import type { Bot, BotId, Mood } from "../bots.ts";
import { action, advance, available, begin, castProject, illustration, lead, line, PROJECTS, without } from "./projects.ts";
import { sampleMonitor } from "./sample.ts";

function bot(id: BotId, mood: Mood = "working"): Bot {
  return {
    id, name: id, role: "", mood, zone: "desk", task: "Check the release",
    label: "Check the release", brief: ["For Monday"], speech: "Checking now.",
  };
}

describe("office projects", () => {
  it.each([
    ["Send two tiny spaceships to Mars!", "rocket"],
    ["Make a path, then plant three trees", "garden"],
    ["Grow a pocket forest, then launch a rocket", "garden"],
    ["Make an aurora and a garden", "print"],
    ["Sketch the AURORA BOREALIS over a lake", "print"],
    ["Make a short film with Google Flow", "film"],
    ["Review our film project", "note"],
    ["Dot, plan the next release", "note"],
    ["Review the rocket launch checklist", "note"],
    ["Build a treehouse for the kids", "note"],
  ])("chooses artwork for “%s”", (text, project) => {
    expect(illustration(text)).toBe(project);
  });

  it("stages each sample with a handoff at the board and a finale at the table", () => {
    const bots = [bot("claude"), bot("grokbot"), bot("muse"), bot("dot")];
    for (const project of ["rocket", "garden", "print"] as const) {
      expect(illustration(PROJECTS[project])).toBe(project);
      const first = begin(bots, project)!;
      const leads = [];
      let run = first;
      for (let step = 0; step < 5; step++) {
        expect(run.step).toBe(step);
        leads.push(lead(run));
        const cast = castProject(bots, run);
        const owner = cast.find((member) => member.id === lead(run))!;
        expect(owner).toMatchObject({
          zone: step === 0 ? "board" : "table", task: PROJECTS[project], label: action(run), speech: null,
        });
        expect(line(run, owner)).toBeTruthy();
        if (step < 4) run = advance(run)!;
        else expect(cast.every((member) => member.zone === "table")).toBe(true);
      }
      expect(leads).toEqual(["dot", "muse", "claude", "grokbot", "dot"]);
      expect(advance(run)).toBeNull();
      expect(first.step).toBe(0);
    }
  });

  it("visits the projector to load the film before the screening", () => {
    const cast = [bot("dot"), bot("muse"), bot("claude"), bot("grokbot")];
    const first = begin(cast, "film")!;
    expect(illustration(PROJECTS.film)).toBe("film");
    const load = { ...first, step: 3 as const };
    expect(castProject(cast, load)[3]).toMatchObject({ zone: "nook", label: "Loading the projector" });
    expect(castProject(cast, advance(load)!).every((member) => member.zone === "table")).toBe(true);
  });

  it("keeps unrelated orders separate even if a verb and a project name straddle the two", () => {
    const bots = [bot("dot"), bot("muse"), bot("claude")];
    const run = begin(bots, [
      { bot: "muse", text: "Design the release page" },
      { bot: "dot", text: "Review the rocket budget" },
    ])!;
    expect(run.project).toBe("note");
    expect(run.crew).toEqual(["muse", "dot"]);
    expect(lead(advance(run)!)).toBe("dot");
    expect(castProject(bots, run)[2]).toBe(bots[2]);
  });

  it("keeps an active order's own label and brief until it retires, leaving the latest task intact", () => {
    const dot = bot("dot");
    const first = begin([dot], [
      { bot: "dot", text: "Please draft a memo!\n\nGoal: Launch" },
      { bot: "dot", text: "Send it to the team\nOutcome: One page" },
    ])!;
    expect(first.crew).toEqual(["dot"]);
    const next = begin([dot], [{ bot: "dot", text: "Check the release\nFor Monday" }])!;
    const last = { ...first, step: 4 as const };
    const actor = castProject([dot], last)[0]!;
    expect(actor).toMatchObject({
      task: "Please draft a memo!", brief: ["Goal: Launch", "Send it to the team", "Outcome: One page"],
    });
    expect(line(last, actor)).toBe("Draft a memo");
    expect(advance(last)).toBeNull();
    expect(dot).toEqual(bot("dot"));
    expect(castProject([dot], next)[0]).toMatchObject({ label: "Check the release", brief: ["For Monday"] });
  });

  it("excludes unavailable helpers and retires the project when the last participant pauses", () => {
    const unavailable = [bot("claude", "paused"), bot("muse", "blocked"), bot("dot", "idle"), bot("grokbot", "away")];
    expect(available(unavailable)).toEqual([]);
    expect(begin(unavailable, "rocket")).toBeNull();
    const bots = [bot("dot"), bot("muse"), bot("claude", "waiting")];
    expect(begin(bots, [])).toBeNull();
    const run = begin(bots, "garden")!;
    expect(run.crew).toEqual(["dot", "muse"]);
    expect(without(run, "claude")).toBe(run);
    const remaining = without(run, "dot")!;
    expect(lead(remaining)).toBe("muse");
    expect(castProject(bots, remaining)[0]).toBe(bots[0]);
    expect(without(remaining, "muse")).toBeNull();
  });

  it("reserves a newly assigned bot's place while the snapshot still shows it paused", () => {
    const paused = bot("muse", "paused");
    const text = "Paint an aurora, then sign the print";
    const run = begin([paused, bot("dot")], [{ bot: "muse", text }])!;
    expect(run.project).toBe("print");
    expect(run.crew).toEqual(["dot", "muse"]);
    expect(castProject([paused], run)[0]).toBe(paused);
    const [artist, helper] = castProject([bot("muse"), bot("dot")], run);
    expect(artist?.task).toBe(text);
    expect(helper?.task).toBe(PROJECTS.print);
  });
});

describe("read-only sample monitor", () => {
  it("keeps requests and history tied to sample threads, outside the live connection", () => {
    const now = Date.UTC(2026, 11, 28, 12);
    const state = sampleMonitor(now);
    expect(state.mode).toBe("simulator");
    expect(state.messages).toEqual([]);
    expect(state.agents.every((agent) => agent.kind === "t3-thread" && agent.speech === null)).toBe(true);
    const request = state.approvals.find(({ status }) => status === "pending")!;
    expect(request.command).toBe("redacted");
    const waiting = state.agents.find(({ id }) => id === request.agentId)!;
    expect(waiting.status).toBe("waiting");
    expect(state.milestones).toContainEqual(expect.objectContaining({
      threadId: waiting.threadId, source: "thread.needs_input", at: request.requestedAt,
    }));
    const threads = new Set(state.agents.map((agent) => agent.threadId));
    for (const event of state.milestones) {
      expect(threads.has(event.threadId)).toBe(true);
      expect(Date.parse(event.at)).toBeLessThanOrEqual(now);
    }
    waiting.task = "Local draft";
    expect(sampleMonitor(now).agents.some((agent) => agent.task === "Local draft")).toBe(false);
  });
});
