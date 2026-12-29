import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { researchExamples, researchSummary } from "@r2-t3/shared";
import { ResearchPulse } from "./ResearchPulse.tsx";
import { fleetSnapshot } from "./office/FleetInsights.tsx";
import { sampleMonitor } from "./office/sample.ts";

it.each(["t3-live", "t3-degraded"] as const)("limits %s pulse and exports to known aggregate fields", mode => {
  const state = sampleMonitor(0);
  state.mode = mode;
  state.researchPulse = researchSummary(researchExamples());
  Object.assign(state.researchPulse, { url: "https://private", pitched: "private" });
  Object.assign(state.researchPulse.categories, { private: 2, languages: "private" });
  const html = renderToStaticMarkup(<ResearchPulse state={state} link="live" />);
  expect(html).toContain("3 unread");
  expect(html).not.toMatch(/private|button|form|input|<a |select|https:/);
  expect(fleetSnapshot(state, 0).researchPulse).toEqual({
    total: 3, unread: 3, pitched: 0, categories: { agents: 1, tooling: 1, prompting: 1 },
  });
});

it("offers a simulator dialog without creating another tab or disclosure", () => {
  const html = renderToStaticMarkup(<ResearchPulse state={sampleMonitor(0)} link="local" />);
  expect(html).toContain('aria-haspopup="dialog"');
  expect(html).not.toMatch(/tabpanel|<details|<summary/);
});
