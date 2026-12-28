import { expect, it } from "vitest";
import { sceneEditor } from "./scene.ts";

it("lets the writer restate a rambling idea but keeps the whole exclusion with its exception", () => {
  const idea = "So like a girl riding a bike but you see the whole thing in a puddle. No people apart from her. Static camera. No rain.";
  const edit = sceneEditor(idea)!;
  const opening = "A bicycle passes upside down in the reflection of a puddle.";
  const result = opening + " No people apart from her. Static camera. No rain.";
  expect(edit(opening)).toBe(result);
  expect(edit(opening + " No people.")).toBe(result);
  expect(edit(" ")).toBeUndefined();
});

it("accepts a respaced time and declines an altered time", () => {
  const edit = sceneEditor("Ok so like a laundromat where clothes are trapped stars at 2am, no people in it")!;
  expect(edit("A glowing laundromat at 2 AM. No people are in the room."))
    .toBe("A glowing laundromat at 2 AM. No people in it");
  expect(edit("A glowing laundromat at midnight.")).toBeUndefined();
  expect(edit("A glowing laundromat at 12am.")).toBeUndefined();
});

it("leaves a short scene, a precise cue or an embedded restriction in the user's words", () => {
  const start = "I want a scene where you see a little wooden robot walking up the mountain ";
  for (const idea of ["Um, a fox.", start + 'whispering "hello!"', start + "with three friends", start + "at 4x speed",
    start + "without getting wet", start + "through a wide angle lens", start + "at sunset".repeat(100)]) {
    expect(sceneEditor(idea)).toBeUndefined();
  }
});
