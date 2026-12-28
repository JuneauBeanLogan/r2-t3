import { describe, expect, it } from "vitest";
import { layOut } from "./boardLayout.ts";
import { sketch } from "./whiteboard.ts";

describe("the whiteboard on phones and wide screens", () => {
  it.each([288, 358, 619, 620, 1040])("keeps independent tap targets inside a %dpx chart", (width) => {
    const board = sketch("Dot, plan an update. Muse, sketch it. Claude, review it. Grokbot, test it.")!;
    const drawing = layOut(board, width);
    expect(drawing.jobs).toHaveLength(4);
    const controls = [drawing.goal!, ...drawing.jobs, ...drawing.owners, drawing.outcome!];
    for (const [index, spot] of controls.entries()) {
      expect(spot.width).toBeGreaterThanOrEqual(44);
      expect(spot.height).toBeGreaterThanOrEqual(44);
      expect(spot.x).toBeGreaterThanOrEqual(0);
      expect(spot.y).toBeGreaterThanOrEqual(0);
      expect(spot.x + spot.width).toBeLessThanOrEqual(width);
      expect(spot.y + spot.height).toBeLessThanOrEqual(drawing.height);
      for (const next of controls.slice(index + 1)) {
        const apart = spot.x + spot.width <= next.x || next.x + next.width <= spot.x ||
          spot.y + spot.height <= next.y || next.y + next.height <= spot.y;
        expect(apart).toBe(true);
      }
    }
  });
});
