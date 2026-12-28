import { describe, expect, it } from "vitest";
import { bearing, pointedView } from "./compass.ts";

const local = ["office", "talk", "activity", "threads"] as const;

describe("studio compass", () => {
  it.each([
    { tabs: ["office", "talk"], angles: [15, 75] },
    { tabs: ["office", "activity", "threads"], angles: [0, 45, 90] },
    { tabs: local, angles: [0, 30, 60, 90] },
  ] as const)("maps short and full strokes to the same destinations for $tabs", ({ tabs, angles }) => {
    expect(tabs.map((_, i) => bearing(i, tabs.length))).toEqual(angles);
    for (const [i, angle] of angles.entries()) {
      const radians = angle * Math.PI / 180;
      for (const reach of [60, 180]) {
        expect(pointedView(tabs, reach * Math.cos(radians), reach * Math.sin(radians))).toBe(tabs[i]);
      }
    }
  });

  it("allows slight drift at the edges of the arc", () => {
    expect(pointedView(local, 100, -10)).toBe("office");
    expect(pointedView(local, -10, 100)).toBe("threads");
  });

  it.each([[0, 0], [20, 15], [300, 50], [100, -50], [-50, 100], [NaN, 80]])(
    "cancels a stroke returning to the lens or leaving the arc (%i, %i)", (x, y) => {
      expect(pointedView(local, x, y)).toBeUndefined();
    },
  );
});
