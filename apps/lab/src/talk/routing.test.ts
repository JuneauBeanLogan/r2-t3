import { describe, expect, it } from "vitest";
import { BOT_IDS, findAgent, PROFILES } from "../bots.ts";
import type { CapabilityManifest, LabState } from "@r2-t3/shared";
import { routeCapability, routingNotice } from "./routing.ts";
import { converse, samePendingRequest, type Context } from "./converse.ts";
import { NO_EDITS, ordersFor, passedOn, sketch, toggled } from "./whiteboard.ts";

const simulator: Context = {
  about: null, topic: null, link: "local", mode: "simulator", approvals: [],
  bots: BOT_IDS.map((id) => ({
    id, name: PROFILES[id].name, role: "", mood: "idle", zone: "desk",
    task: "", label: "", brief: [], speech: null,
  })),
};

describe("routing before rehearsal", () => {
  it.each([
    "Can you make a playlist on Spotify?", "Hey Spotify, make a quiet playlist.",
    "Ask Spotify to make me a quiet playlist.", "Hey Muse, can you make a playlist on Spotify?",
    "Make a playlist on Acme Audio.", "Dot, play a song on Apple Music",
    "Ask Dot to plan the evening and then make a quiet playlist on Spotify.",
    "Order Taco Bell", "Send the report to Slack", "Delete my account", "Send $100",
    "Can you deploy the app?", "Could you deploy the app", "Muse, can you design a poster?",
    "Don’t deploy it, then test the release", "Please don't ship. Muse, review the logo.",
    "Explain “deploy the app”.", "'Deploy this' is just an example.", "Example: Dot review the homepage",
    "Hey Acme, make a delivery", "Ask Acme to send a message",
    "Add milk in SuperMart", "Build a shopping list on ShopNest", "Acme, build a website",
    "Dot, frobnicate wibble", "test", "Build one on acme",
    "Build A. Then ask Acme to do a thing.", "Tell Dot to deploy it and tell Acme to roll it back",
    "Make NewCo build a website",
    "Give Acme a build task",
    "Dot build this. Also have ShopNest deliver it",
    "Launch the MusicPro bot",
    "Build a Q4 plan in my NoteHQ workspace",
    "Check Notion for changes",
    "Tell Dot to build this and let AcmeBot test it",
    "Make a plan, then get RadioCo to play the demo",
    "Make FooBot design a poster",
    "Build this with the Acme assistant",
    "Build a page via my CloudCo account",
    "Draft a review and ask @supply-chain to ship it",
    "Dot, build the site then use RemoteBox to host it",
    "Use Paperbot to plan the release",
    "Ask the company bot to update its status",
    "Create a task in our new NotesHQ workspace",
    "Have Pocket Radio play some music",
    "Tell Dot to build it, then notify SoundCo",
    "Build this for me and tell outsider to take over",
    "Plan my trip and play a podcast",
    "Use MusicCo to play a song",
    "Build the page and place an order",
    "Plan it. Do not let anyone run it.",
    "Could you build the site then have Dot review it",
    "“Ask Grok Bot to build this”",
    "Build an app with NewCo",
    "Build a website using my SuperAgent",
    "Build a page for @WebCo",
    "Make New Co build the site",
    "Assign NewCo the build",
    "Check my calendar",
    "Build a site and schedule it with Calendly",
    "Make Seaside Media publish our launch",
    "Build a homepage and route it through the SoundDock",
    "Build the plan, then give @Unlisted the rest",
    "Tell Dot to create a draft then assign it to @NewsBot",
    "Make a quiet playlist on Acme Audio.",
    "Make a quiet playlist on Spotify.",
    "Don’t make a playlist on Spotify.",
    "Explain “make a playlist on Spotify”.",
    "Could you connect Spotify?",
    "Can Spotify play music?",
    "Hey Muse, what is Spotify?",
    "Spotify, can you help?",
    "Hey Spotify",
    "“Make a playlist on Spotify” is just an example.",
  ])("does not assign or nudge for %s", (text) => {
    for (const about of [null, ...BOT_IDS]) {
      const board = sketch(text, about)!;
      expect(ordersFor(board)).toEqual([]);
      expect(board.firm).toBe(false);
      expect(converse(text, { ...simulator, about }).steps).toEqual([]);
    }
  });

  it("explains the missing provider without inventing a handoff", () => {
    expect(converse("Play a song on Spotify", simulator).text).toMatch(/no connected.*spotify/i);
    expect(converse("Order Taco Bell", simulator).text).toMatch(/no connected.*taco bell/i);
  });

  it("keeps the projector and plain local tools distinct from company services", () => {
    expect(routingNotice("Play the film on the office projector")).toBeUndefined();
    expect(routingNotice("I have a question")).toBeUndefined();
    expect(routingNotice("Show me my film")).toBeUndefined();
    expect(routingNotice("Play chill beats on Spotify")).toContain("music.play");
    expect(routingNotice("Delete my Spotify account")).not.toContain("music.play");
    expect(routingNotice("Hey Spotify")).not.toContain("music.play");
    expect(ordersFor(sketch("Build the app with React")!)).toMatchObject([{ bot: "grokbot" }]);
    expect(ordersFor(sketch("Tell Dot to design a mockup with a red border")!)).toMatchObject([{ bot: "dot" }]);
  });

  it("discards both kinds of overrides when dictation changes the assignment", () => {
    const text = "Muse review the homepage. Dot review the report.";
    const first = sketch(text)!.jobs[0]!;
    const once = passedOn(NO_EDITS, first);
    const twice = passedOn(once, sketch(text, null, once)!.jobs[0]!);
    expect(sketch(text, null, twice)!.jobs[0]!.bots).toEqual(["claude"]);
    for (const edits of [twice, toggled(NO_EDITS, first.key)]) {
      const changed = sketch("Dot review the report.", null, edits)!;
      expect(changed.jobs[0]).toMatchObject({ bots: ["dot"], on: true });
      expect(ordersFor(changed)).toEqual([]);
      expect(ordersFor(sketch("Dot review the report.")!)).toMatchObject([{ bot: "dot" }]);
    }
  });
});

describe("provider declarations", () => {
  const music: CapabilityManifest = {
    id: "fixture", vendor: "Acme", connected: true, trustTier: "scoped-action",
    capabilities: ["music.play", "music.search"], requiresHumanApproval: ["music.play"],
  };

  it("never treats external review as an automatic action or a studio permission", () => {
    expect(routeCapability([music], "Acme", "music.play")).toEqual({ kind: "review", providerId: "fixture" });
    expect(routeCapability([music], "Other", "music.play").kind).toBe("unavailable");
    expect(routeCapability([music], "Acme", "music.play", "other").kind).toBe("unavailable");
    expect(routeCapability([music], "Acme", "music.playlist").kind).toBe("unavailable");
    expect(routeCapability([{ ...music, connected: false }], "Acme", "music.play").kind).toBe("unavailable");
    expect(routeCapability([{ ...music, trustTier: "read-only" }], "Acme", "music.play").kind).toBe("unavailable");
    expect(routeCapability([{ ...music, capabilities: ["studio.build"] }], "Acme", "studio.build").kind).toBe("unavailable");
    expect(routeCapability([music, { ...music, id: "other" }], "Acme", "music.play").kind).toBe("ambiguous");
    expect(routeCapability([music, { ...music, vendor: "Other" }], "Acme", "music.play").kind).toBe("ambiguous");
  });

  it("retains named assignments and treats a missing action as unsent", () => {
    expect(ordersFor(sketch("Hey Muse, design new icons")!)).toMatchObject([{ bot: "muse" }]);
    expect(sketch("Hey Claude Duet")!.called).toEqual(["claude"]);
    expect(converse("Dot, frobnicate wibble", simulator)).toMatchObject({
      steps: [], lost: true, text: expect.stringContaining("Nothing sent"),
    });
    const paused: Context = { ...simulator, bots: simulator.bots.map((b) => ({ ...b, mood: "paused" })) };
    expect(converse("Tell Dot to test the change", paused).steps).toEqual([]);
    expect(converse("Tell Dot to test the change", { ...simulator, link: "reconnecting" }).steps).toEqual([]);
  });

  it("never borrows another assistant’s identity or a duplicate seat", () => {
    const state: LabState = {
      mode: "simulator", stations: [], agents: [], messages: [], milestones: [], approvals: [],
      computers: [], fleet: [], updatedAt: "2026-12-28T00:00:00Z",
    };
    const duet: LabState["agents"][number] = {
      id: "duet", kind: "duet", modelFamily: "anthropic", name: "Claude Duet", role: "",
      stationId: "studio-board", status: "idle", task: "", threadId: null, speech: null,
      computerStationId: null, updatedAt: state.updatedAt,
    };
    expect(findAgent({ ...state, agents: [duet] }, "claude")).toEqual(duet);
    expect(findAgent({ ...state, agents: [{ ...duet, id: "other" }] }, "claude")).toBeUndefined();
    expect(findAgent({ ...state, agents: [{ ...duet, kind: "t3-thread" }] }, "claude")).toBeUndefined();
    expect(findAgent({ ...state, agents: [duet, { ...duet }] }, "claude")).toBeUndefined();
    expect(findAgent({ ...state, agents: [duet], mode: "t3-live" }, "claude")).toBeUndefined();
  });

  it("binds a queued answer to the exact request and rejects changed or ambiguous prompts", () => {
    const request: Context["approvals"][number] = {
      id: "a", agentId: "dot", bot: "dot", stationId: "review-desk", title: "Plan", detail: "Demo",
      command: "plan", status: "pending", requestedAt: "2026-12-28T00:00:00Z", resolvedAt: null,
    };
    expect(samePendingRequest([request], [{ ...request }])).toBe(true);
    expect(samePendingRequest([], [request])).toBe(false);
    expect(samePendingRequest([request], [request, { ...request, id: "b" }])).toBe(false);
    for (const field of ["id", "agentId", "title", "detail", "command", "requestedAt"] as const) {
      expect(samePendingRequest([request], [{ ...request, [field]: "changed" }])).toBe(false);
    }
    expect(converse("go ahead", { ...simulator, approvals: [request] }).steps).toEqual([]);
  });
});
