import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { analyzeOps } from "@r2-t3/shared";
import { fleetSnapshot, OpsEfficiency } from "./FleetInsights.tsx";
import { sampleMonitor } from "./sample.ts";

function fixture() {
  const state = sampleMonitor(0);
  state.mode = "t3-live";
  state.environments = [{ environmentId: "private", label: "https://private.invalid", status: "stale",
    lastError: "Bearer canary" }];
  state.milestones = [0, 1].map(i => ({
    ...state.milestones[0]!, id: String(i), threadId: "private", environmentId: "private",
    at: new Date(i * 5000).toISOString(), title: "private prompt", detail: "/tmp/canary --token",
    source: "thread.run_settled", outcome: "failed",
  }));
  return state;
}

it("rebuilds receipt analytics even if the upstream summary contains private data", () => {
  const state = fixture();
  state.opsTelemetry = { ...analyzeOps(state), hints: ["private"] };
  const receipt = fleetSnapshot(state, 0);
  expect(receipt.opsTelemetry).toEqual(analyzeOps(state));
  expect(JSON.stringify(receipt)).not.toMatch(/private|Bearer|canary|token|https?:|prompt|tmp/i);
});

it("renders live host timing and fixed hints without controls or private text", () => {
  const html = renderToStaticMarkup(<OpsEfficiency telemetry={analyzeOps(fixture())} />);
  expect(html).toContain('aria-label="Ops Efficiency"');
  expect(html).toContain("Host 1 · 5.0s / 5.0s");
  expect(html).toContain("Pause retries");
  expect(html).not.toMatch(/private|canary|<button|<input|<form|<a /);
});
