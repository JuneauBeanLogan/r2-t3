import { renderToStaticMarkup } from "react-dom/server";
import { boardSummary, groupCards, officeFamily } from "@r2-t3/shared";
import { expect, it } from "vitest";
import { BoardWall } from "./BoardWall.tsx";
import { sampleMonitor } from "./sample.ts";

it.each([["anthropic","opus"], ["openai","astra"], ["google","neon"], ["xai","sol"], ["studio","unknown"],
  ["https://private.invalid/opus","unknown"]])("classifies %s from reported family only", (family, alias) => {
  expect(officeFamily(family)).toBe(alias);
});

it("shows a rehearsal and requires an independent review of the same artifact", () => {
  const cards = groupCards("private-topic", new Date(0).toISOString());
  const board = boardSummary(cards);
  expect(board.projects).toEqual([{ builder: "sol", reviewer: "opus", reviewed: true, remaining: 1 }]);
  const html = renderToStaticMarkup(<BoardWall link="local" state={{ ...sampleMonitor(), board }} />);
  expect(html).toContain("Form Cross-Model Group Project");
  expect(html).toContain("Cross-family review recorded");
  expect(html).not.toContain("private-topic");
  const review = cards[1]!;
  review.artifactRef = "other";
  expect(boardSummary(cards).projects[0]?.reviewed).toBe(false);
  review.artifactRef = cards[0]!.artifactRef;
  review.modelFamily = "xai";
  expect(boardSummary(cards).projects[0]?.reviewed).toBe(false);
  const call = cards[0]!;
  if (call.type !== "squad_call") throw new Error("missing call");
  call.seats[1].modelFamily = "xai";
  expect(boardSummary(cards).projects).toEqual([]);
});

it.each(["t3-live", "t3-degraded"] as const)("renders only safe observations for %s", mode => {
  const state = sampleMonitor();
  state.mode = mode;
  state.agents[0]!.name = "private-title";
  state.environments = [{ label: "Air", environmentId: "private", status: "live" },
    { label: "https://private.invalid", environmentId: "private2", status: "stale", lastError: "Bearer canary" }];
  const html = renderToStaticMarkup(<BoardWall link="live" state={state} />);
  expect(html).toContain("READ ONLY");
  expect(html).toContain("Air");
  expect(html).toContain("neon");
  expect(html).not.toMatch(/private|https:|canary|Bearer|<button|<form|<input/);
});
