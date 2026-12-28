import { describe, expect, it } from "vitest";
import { framing } from "./framing.ts";

describe("camera diagram", () => {
  it("locates the subject independently of the camera angle and movement", () => {
    expect(framing("Wide shot from eye level, keeping the camera static while framing the spinning dryer off-center to the left."))
      .toEqual({ x: "left", y: undefined, angle: "Eye level", shot: "Wide", movement: "Locked" });
    expect(framing("Float at water level, the boat’s bow low in the frame with sky stretching above it."))
      .toMatchObject({ angle: "Water level", y: "low" });
    expect(framing("Low‑angle close-up on the rim of a mug."))
      .toMatchObject({ angle: "Low angle", shot: "Close up", y: undefined });
    expect(framing("Pan left, keeping the lamp in the upper right corner."))
      .toMatchObject({ movement: "Pan left", x: "right", y: "high" });
  });

  it.each([
    ["Slowly tilt upwards from knee height.", "Tilt up"],
    ["The camera pans to the right.", "Pan right"],
    ["Dolly forward at street level.", "Push in"],
    ["Pull back to reveal the workshop.", "Pull back"],
    ["Camera zooms out with the sun above centre.", "Zoom out"],
    ["Track alongside at water level.", "Track"],
  ])("recognizes movement in %s", (note, movement) => {
    expect(framing(note)?.movement).toBe(movement);
  });

  it("keeps independent cues when one axis is ambiguous", () => {
    expect(framing("Eye-level shot, one light in the right third and one in the left third."))
      .toMatchObject({ angle: "Eye level", x: undefined });
    expect(framing("Pan left then pan right from the lower third."))
      .toMatchObject({ movement: undefined, y: "low" });
  });

  it.each([
    "", "Keep the light soft.", "A pan left on the stove.", "The cyclist tilts up the bottle.",
    "Never push in.", "Avoid a close-up.", "Don’t zoom in.", "Do not pan right.",
    "Zoom out instead of pushing in.", "Wide shot or close-up?", "A sign reads “Pan left”.",
    "Pan left to right.", "Pan right. Pan left.", "Static camera, then tilt down.",
  ])("keeps a neutral frame for %s", note => {
    expect(framing(note)).toBeUndefined();
  });
});
