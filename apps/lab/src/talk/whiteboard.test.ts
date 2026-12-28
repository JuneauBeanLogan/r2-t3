import { describe, expect, it } from "vitest";
import { ordersFor, sketch } from "./whiteboard.ts";

describe("simulator drafts", () => {
  it("keeps the suggested release plan as one assignment to Dot", () => {
    const board = sketch("Dot, plan the next release")!;
    expect(ordersFor(board)).toEqual([
      { bot: "dot", title: "Plan the next release", text: "Plan the next release\nOutcome: A plan to work from" },
    ]);
    expect(board.goal).toBe("The next release");
  });

  it("respects named owners before commas, even when automatic routing would choose someone else", () => {
    const board = sketch("Claude and Muse, plan our next launch, then Dot, test it")!;
    expect(ordersFor(board).map(({ bot, title }) => [bot, title])).toEqual([
      ["claude", "Plan our next launch"],
      ["muse", "Plan our next launch"],
      ["dot", "Test our next launch"],
    ]);
  });

  it("keeps next as a spoken step separator after a complete instruction", () => {
    const board = sketch("Build the app next test it and then ask Claude to review it")!;
    expect(ordersFor(board).map(({ bot, title }) => [bot, title])).toEqual([
      ["grokbot", "Build the app, then test the app"],
      ["claude", "Review the app"],
    ]);
  });

  it("keeps an explicit recipient for a request that contains a comma", () => {
    expect(ordersFor(sketch("Ask Muse, plan the release")!)).toMatchObject([{ bot: "muse", title: "Plan the release" }]);
  });

  it("still lets the operator make an ordinary update to a project", () => {
    expect(ordersFor(sketch("Dot, update the timeline")!)).toMatchObject([{ bot: "dot", title: "Update the timeline" }]);
  });
});
