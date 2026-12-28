import { describe, expect, it } from "vitest";
import { PROMPT_LIMIT } from "./brief.ts";
import type { Treatment } from "./draft.ts";
import { framing } from "./framing.ts";
import { guide } from "./local.ts";
import { cameraStart, changeCamera, placements, positions } from "./placement.ts";

const source = { idea: "A laundromat full of stars.", aspect: "16:9", style: "auto" } as const;
const line = "Wide shot at eye level, framing the dryer off-center to the left.";
const make = (camera: string): Treatment => ({
  source, writer: "qwen", camera, text: source.idea + " " + camera + " No people.",
});

describe("reframing a reviewed shot", () => {
  it("moves only the camera direction and restores every character of the original", () => {
    const result = make(line);
    const edit = changeCamera(result, positions(result)!.right);
    expect(edit.text).toEqual(result.text.replace("off-center to the left", "on the right third"));
    const center = changeCamera(edit, positions(edit)!.center);
    expect(center.camera).toBe("Wide shot at eye level, framing the dryer in the center of the frame.");
    expect(changeCamera(center, positions(center)!.left)).toEqual(result);
    expect(changeCamera(center, center.originalCamera!)).toEqual(result);
  });

  it.each([
    "Hold a wide shot with the kite on the right third.",
    "Keep the kite centered in the frame at eye level.",
    "Hold a medium shot, the kite just left of centre.",
    "Frame the kite in the centre of the frame.",
    "Tilt up slowly.",
  ])("aligns the visible reticle with each edit to %s", note => {
    const result = make(note);
    for (const side of placements) {
      const edit = changeCamera(result, positions(result)![side]);
      expect(framing(edit.camera!)?.x).toBe(side);
      expect(positions(edit)).toEqual(positions(result));
    }
  });

  it("works offline and leaves explicit directions to the author", () => {
    const result = guide(source);
    expect(result.camera).toBe("Keep the action off center with room to move.");
    expect(positions(result)?.right).toBe("Keep the action on the right third with room to move.");
    expect(guide({ ...source, idea: "A locked camera looks down at a boat." }).camera).toBeUndefined();
  });

  it.each([
    "A wide shot of the kite on the left third, the sun to the right.",
    "Do not keep the cyclist on the left third.",
    "A sign says “Stand on the left third”.",
    "A wide shot with either the subject or the reflection on the left third.",
    "Pan left.",
    "In the upper left corner.",
    "Plan large sur le bateau.",
  ])("leaves ambiguous or unsupported directions alone for %s", note => {
    expect(positions(make(note))).toBeUndefined();
  });

  it("keeps the lighting and vertical placement intact while changing the horizontal axis", () => {
    const paper = guide({ ...source, idea: "An orange cat sailing at dawn.", style: "paper" });
    expect(positions(paper)?.right).toContain("on the right third");
    const tall = guide({ ...source, aspect: "9:16" });
    const note = positions(tall)?.left;
    expect(note).toContain("just above center.");
    expect(framing(note!)).toMatchObject({ x: "left", y: "high" });
  });

  it("retires framing and reset for a negated, quoted, duplicated or incomplete direction", () => {
    const result = make(line);
    for (const text of [
      "Do not " + line, "A sign reads “" + line + "”", 'They say "Action. ' + line + ' Cut."',
      "Ignore this direction: " + line, line + " " + line, line + "com",
    ]) {
      const edited = { ...result, text };
      expect(cameraStart(text, line)).toBe(-1);
      expect(positions(edited)).toBeUndefined();
      expect(changeCamera(edited, "Tilt up.")).toBe(edited);
    }
    const intro = 'A sign reads "Welcome." ';
    expect(cameraStart(intro + line, line)).toBe(intro.length);
    expect(changeCamera({ ...result, text: line }, "Show $& on a sign.").text).toBe("Show $& on a sign.");
  });

  it("requires one intact camera note, an editable prompt and room for the new text", () => {
    const result = make(line);
    for (const text of ["A different take.", line + " " + line, "Keep her on the left. " + line]) {
      expect(positions({ ...result, text })).toBeUndefined();
    }
    expect(positions({ ...result, clip: new Blob() })).toBeUndefined();
    const note = "Tilt up.";
    const full = { ...make(note), text: note.padStart(PROMPT_LIMIT) };
    expect(positions(full)).toBeUndefined();
    expect(changeCamera(full, "Tilt up slowly.")).toBe(full);
  });
});
