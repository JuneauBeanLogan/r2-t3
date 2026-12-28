import { describe, expect, it } from "vitest";
import { aperture } from "./layout.ts";

describe("office cinema sightlines", () => {
  for (const [width, height, x, y] of [
    [320, 568, 172, 169], [390, 744, 328, 176], [430, 932, 350, 194], [768, 1024, 650, 227],
    [568, 320, 360, 106], [844, 390, 682, 118], [1024, 768, 719, 192], [1280, 844, 1001, 209],
  ] as const) {
    it("keeps both ratios inside " + width + "×" + height + " with the projector visible", () => {
      for (const aspect of ["9:16", "16:9"] as const) {
        const view = aperture(width, height, { x, y }, aspect);
        expect(view.w / view.h).toBeCloseTo(aspect === "9:16" ? 9 / 16 : 16 / 9);
        expect(view.x).toBeGreaterThanOrEqual(10);
        expect(view.x + view.w).toBeLessThanOrEqual(width - 10);
        expect(view.y).toBeGreaterThanOrEqual(54);
        expect(view.y + view.h).toBeLessThanOrEqual(height - 60);
        expect(view.y > y + 8 || view.x + view.w < x - 16).toBe(true);
      }
    });
  }
});
