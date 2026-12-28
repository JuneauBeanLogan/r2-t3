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

it("recognizes the same clock in natural speech and keeps the original exclusion", () => {
  const edit = sceneEditor("Ok so like a laundromat where clothes are trapped stars at 2am, no people in it")!;
  for (const time of ["two in the morning", "02:00 AM", "2 a.m.", "two o’clock in the morning"]) {
    const light = "A laundromat glows blue at " + time + (time.endsWith(".") ? "" : ".");
    expect(edit(light + " No people are present.")).toBe(light + " No people in it");
  }
  expect(edit("A laundromat at two in the afternoon.")).toBeUndefined();
  expect(edit("Two machines glow in the morning.")).toBeUndefined();
  expect(edit("A shop at 2:30 AM.")).toBeUndefined();
  expect(edit("A shop at 2 AM closes at 8 AM.")).toBeUndefined();
  expect(edit("A laundromat. No people arrive at 2 AM.")).toBeUndefined();
});

it("keeps clocks in sequence even when both are present", () => {
  const edit = sceneEditor("Like I want this long shadow of a tree to move from 4:15pm until 6pm")!;
  const correct = "A tree casts a moving shadow from 4:15 PM until six in the evening.";
  expect(edit(correct)).toBe(correct);
  expect(edit("A shadow moves from 6 PM until 4:15 PM.")).toBeUndefined();
});

it("leaves a short scene, a precise cue or an embedded restriction in the user's words", () => {
  const start = "I want a scene where you see a little wooden robot walking up the mountain ";
  for (const idea of ["Um, a fox.", start + 'whispering "hello!"', start + "with three friends", start + "at 4x speed",
    start + "without getting wet", start + "through a wide angle lens", start + "at sunset".repeat(100)]) {
    expect(sceneEditor(idea)).toBeUndefined();
  }
});
