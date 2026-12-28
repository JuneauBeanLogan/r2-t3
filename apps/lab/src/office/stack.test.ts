import { describe, expect, it } from "vitest";
import type { Run } from "./projects.ts";
import { LABEL_LIMIT, MACHINES, TOOLS, place, readStack, slotFor, toolFor, toolLabel, type Stack } from "./stack.ts";

const demo = () => readStack(null, true);
const film: Run = { step: 0, crew: ["dot"], project: "film", orders: [], paused: false };

describe("the workshop equipment shelf", () => {
  it("starts with demo equipment only in a sample session", () => {
    expect(demo()).toEqual(["github", "figma", "flow"]);
    expect(readStack(null, false)).toEqual([null, null, null]);
    expect(readStack(JSON.stringify([null, null, null]), true)).toEqual([null, null, null]);
  });

  it("swaps a selected tool with its old position and leaves other pins in place", () => {
    const before = demo();
    const after = place(before, 1, "flow");
    expect(before).toEqual(demo());
    expect(after).toEqual(["github", "flow", "figma"]);
    expect(place(after, 0, null)).toEqual([null, "flow", "figma"]);
  });

  it("uses the actual projector tapped, including after a queued scene", () => {
    const pins: Stack = [{ name: "Studio 1", machine: "projector" }, null, "flow"];
    expect(slotFor(pins, film)).toBe(0);
    expect(slotFor(pins, { ...film, slot: 2, step: 4 })).toBe(2);
    expect(slotFor(place(pins, 2, "figma"), { ...film, slot: 2 })).toBe(0);
    expect(slotFor(pins, { ...film, project: "note" })).toBe(-1);
    expect(slotFor(pins)).toBe(-1);
  });

  it("restores only the displayed name and illustration for personal tools", () => {
    const saved = JSON.stringify([
      { name: "  A\u202eBC ", machine: "scope", href: "https://example.invalid/", auth: "never" },
      { name: "Unknown", machine: "constructor" }, "__proto__",
    ]);
    const pins = readStack(saved, false);
    expect(pins).toEqual([{ name: "ABC", machine: "scope" }, null, null]);
    expect(toolFor(pins[0])?.href).toBeUndefined();
    expect(toolLabel("x".repeat(200))).toHaveLength(LABEL_LIMIT);
  });

  it("discards stale or malformed preferences safely", () => {
    for (const data of ["{", "[]", "false", '["flow"]', '{"0":"figma"}']) {
      expect(readStack(data, true)).toEqual(demo());
    }
    expect(readStack('[null,"unknown",{"machine":"press","name":" "}]', false)).toEqual([null, null, null]);
  });

  it("only opens built-in HTTPS destinations from the catalog", () => {
    for (const entry of Object.values(TOOLS)) {
      expect(MACHINES[entry.machine]).toBeDefined();
      if ("href" in entry) {
        const link = new URL(entry.href);
        expect(link.protocol).toBe("https:");
        expect(link.search + link.username + link.password).toBe("");
      }
    }
  });
});
