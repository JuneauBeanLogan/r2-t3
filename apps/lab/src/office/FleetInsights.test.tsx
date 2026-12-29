import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { LabState } from "@r2-t3/shared";
import { copyFleetSnapshot, fleetSnapshot, freshness, FleetInsights } from "./FleetInsights.tsx";
import { sampleMonitor } from "./sample.ts";

const now = Date.UTC(2026, 11, 29, 12);
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
it.each([
  [undefined, "never"], ["invalid", "never"], [ago(-60), "just now"], [ago(59), "just now"],
  [ago(60), "1m ago"], [ago(120), "2m ago"], [ago(3600), "1h ago"], [ago(86400), "1d ago"],
] as const)("formats sync %s against an explicit clock", (at, expected) => {
  expect(freshness(at, now)).toBe(expected);
});

function fixture(): LabState {
  const state = sampleMonitor(now);
  state.mode = "t3-live";
  state.environments = [
    { environmentId: "raw-host", label: "AIR", status: "live", lastSyncAt: ago(10) },
    { environmentId: "private-id", label: "https://private.invalid?token=canary", status: "stale",
      lastSyncAt: ago(120), lastError: "Bearer canary" },
    { environmentId: "secret", label: "SafeLookingCanary", status: "degraded" },
  ];
  state.journal = { bytes: 99, events: 4, compactions: 5, compactedAt: "canary", recoveredTails: 1, overBudget: true, compactionFailed: false };
  state.agents = state.agents.map(a => ({ ...a, name: "private-title", task: "canary", environmentId: "raw-host" }));
  state.approvals[0]!.command = "private-command";
  state.approvals.push({ ...state.approvals[0]!, id: "private-request" });
  state.milestones[0]!.detail = "private-artifact";
  return state;
}

it("exports only public constants, relative ages, thread counts and flags", () => {
  const state = fixture();
  const receipt = fleetSnapshot(state, now);
  expect(receipt.hosts).toEqual([
    { label: "Air", status: "live", freshness: "just now", attention: 2 },
    { label: "Host 2", status: "stale", freshness: "2m ago", attention: 1 },
    { label: "Host 3", status: "degraded", freshness: "never", attention: 1 },
  ]);
  expect(receipt.summary).toMatchObject({ live: 1, stale: 1, degraded: 1, active: 2, failed: 1, approvals: 1, attention: 6 });
  expect(receipt.journal).toEqual({ overBudget: true, compactionFailed: false, recoveredTail: true });
  expect(receipt.boardLaws).toHaveLength(4);
  expect(JSON.stringify(receipt)).not.toMatch(/raw-|private|canary|https?:|secret|token|Bearer|2026|release|layout/i);
  expect(fleetSnapshot(state, now, true).summary).toMatchObject({ live: 0, disconnected: 3 });
});

it("rejects unexpected wire values and never interpolates arbitrary metadata", () => {
  const state = fixture();
  Object.assign(state.environments![0]!, { status: "private", label: null, lastSyncAt: "private" });
  Object.assign(state.journal!, { overBudget: "private", recoveredTails: "private" });
  Object.assign(state, { board: { recent: [{ owner: "private" }] } });
  expect(JSON.stringify(fleetSnapshot(state, now))).not.toMatch(/private/);
  const html = renderToStaticMarkup(<FleetInsights state={state} disconnected={false} />);
  expect(html).toContain("Copy sanitized fleet snapshot");
  expect(html).not.toMatch(/private|canary|Bearer/i);
});

it("offers exactly the same sanitized JSON for denied, missing and supported clipboards", async () => {
  const state = fixture();
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("private"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  try {
    expect(await copyFleetSnapshot(state, now, false)).toBe("done");
    const json = writeText.mock.calls[0]![0];
    expect(JSON.parse(json)).toEqual(fleetSnapshot(state, now));
    expect(await copyFleetSnapshot(state, now, false)).toBe(json);
    vi.stubGlobal("navigator", {});
    expect(await copyFleetSnapshot(state, now, false)).toBe(json);
  } finally { vi.unstubAllGlobals(); }
});
