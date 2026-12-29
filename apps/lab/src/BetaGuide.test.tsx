import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BetaGuide, readiness } from "./BetaGuide.tsx";
import { shortcut } from "./navigation/useKeyboardNav.ts";
import { sampleMonitor } from "./office/sample.ts";

const tabs = ["office", "threads", "activity", "talk"] as const;
const key = { key: "2", ctrlKey: false, altKey: false, metaKey: false, repeat: false,
  isComposing: false, defaultPrevented: false };

it.each(["ctrlKey", "metaKey", "altKey", "repeat", "isComposing", "defaultPrevented"])("ignores %s", flag => {
  for (const value of ["?", "1"]) {
    expect(shortcut({ ...key, key: value, [flag]: true }, tabs, "simulator", null, null)).toBeUndefined();
  }
});

it.each(["input", "textarea", "select", "[contenteditable]"])("leaves keys in %s untouched", selector => {
  const focus = { closest: (css: string) => css.split(", ").includes(selector) ? {} : null } as Element;
  for (const value of ["?", "2"]) {
    expect(shortcut({ ...key, key: value }, tabs, "t3-live", focus, null)).toBeUndefined();
  }
});

it("only toggles the guide when no other modal owns the keyboard", () => {
  const help = { ...key, key: "?" };
  expect(shortcut(help, tabs, "simulator", null, null)).toBe("guide");
  expect(shortcut(help, tabs, "simulator", null, "guide")).toBe("guide");
  expect(shortcut(help, tabs, "simulator", null, "other")).toBeUndefined();
  expect(shortcut(key, tabs, "simulator", null, "other")).toBeUndefined();
  expect(shortcut(key, tabs, "simulator", null, "guide")).toBeUndefined();
});

it("uses fixed keys even when the available tabs change", () => {
  const actions = ["1", "2", "3", "4"].map(value =>
    shortcut({ ...key, key: value }, ["talk", "office"], "simulator", null, null));
  expect(actions).toEqual(["office", undefined, undefined, "talk"]);
  expect(shortcut(key, tabs, "t3-live", null, null)).toBe("threads");
});

it.each(["t3-live", "t3-degraded"] as const)("keeps %s read only, even with an extra tab", mode => {
  const state = sampleMonitor(0);
  state.mode = mode;
  state.environments = [
    { environmentId: "private", label: "https://private.invalid", status: "live" },
    { environmentId: "secret", label: "secret", lastError: "Bearer token", status: "stale" },
  ];
  const lab = { state, link: "live" as const };
  expect(readiness(lab).hosts).toBe("1/2");
  expect(shortcut({ ...key, key: "4" }, tabs, mode, null, null)).toBeUndefined();
  const html = renderToStaticMarkup(<BetaGuide lab={{ ...lab, link: "reconnecting" }} tabs={tabs} onClose={() => {}} />);
  expect(html).toContain("Read-Only Fleet Monitor");
  expect(html).toContain("Live-Control HOLD: ON");
  expect(html).toContain("Reconnecting");
  expect(html).toContain("0/2");
  expect(html.match(/<button/g)).toHaveLength(1);
  expect(html).not.toMatch(/Talk|private|secret|Bearer|token|https?:|<form|<input|Nudge|Spawn|Send/);
});

it("distinguishes unavailable, healthy, recovered and over-budget journals", () => {
  const state = sampleMonitor(0);
  const lab = { state, link: "local" as const };
  expect(readiness(lab)).toEqual({ connection: "Local demo", hosts: "Demo only", journal: "Not reported" });
  state.journal = { bytes: 1, events: 1, compactions: 0, recoveredTails: 0, overBudget: false, compactionFailed: false };
  expect(readiness(lab).journal).toBe("OK");
  state.journal.recoveredTails++;
  expect(readiness(lab).journal).toBe("Recovered");
  state.journal.overBudget = true;
  expect(readiness(lab).journal).toBe("Over budget");
  state.journal.compactionFailed = true;
  expect(readiness(lab).journal).toBe("Compaction failed");
});
