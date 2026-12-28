import { describe, expect, it } from "vitest";
import type { Treatment } from "../flow/draft.ts";
import { guide } from "../flow/local.ts";
import { changeCamera } from "../flow/placement.ts";
import { storyboard, subjectName } from "./story.ts";

function take(idea: string): Treatment {
  return guide({ idea, style: "paper", aspect: "9:16" });
}

describe("on-device shots", () => {
  it.each([
    ["A brave kitten on a canoe", "voyage"],
    ["A candle lights a tiny bookstore", "bookshop"],
    ["A tiny café", "bookshop"],
    ["a dryer at 2 a.m.", "laundry"],
    ["a kitten in a flower garden", "garden"],
    ["Tiny white rocket", "flight"],
    ["A wolf leaping through snowy streets", "journey"],
    ["A red kite over the sea", "journey"],
    ["A glowing train passes through a mountain range", "journey"],
    ["The northern lights", "journey"],
    ["A red balloon over the desert", "journey"],
    ["An island appears above Tokyo", "title"],
    ["An old sign saying “Sailboat”, no rockets", "title"],
  ])("routes %s to %s", (idea, scene) => {
    expect(storyboard(take(idea)).scene).toBe(scene);
  });

  it("builds a shot out of the subject, its own color, the setting and motion", () => {
    const subject = storyboard(take("a blue fox jumps through snowy downtown at sunset, chasing a red ball"));
    expect(subjectName(subject)).toBe("Fox");
    expect(subject.cast).toMatchObject({
      actor: "fox", place: "city", jump: true, snow: true, sunset: true,
      tint: "#4796e3", ball: true, ballColor: "#e44d42",
    });
    expect(storyboard(take("A dog follows a red ball under a blue sky")).cast.tint).toBeUndefined();
    expect(storyboard(take("A robot on a skateboard in the rainy city, no fox or snow")).cast)
      .toMatchObject({ actor: "robot", skate: true, rain: true, snow: false });
  });

  it("reads height, angle, and lock independently from a complete direction", () => {
    const shot = storyboard(take("A sailboat. A locked shot at water level, bow low in the frame."));
    expect(shot).toMatchObject({ scene: "voyage", y: "low", angle: "Water level", motion: "Locked" });
  });

  it("reuses an exposed shot only while the final camera direction still matches", () => {
    const source = take("A silver rocket over the ocean").source;
    const camera = "Tilt up with the rocket on the left third.";
    const partial: Treatment = { source, writer: "qwen", camera, text: camera };
    const shot = storyboard(partial);
    expect(storyboard({ ...partial, text: "A silver rocket. " + camera + " Smoke trails behind it." })).toEqual(shot);
    expect(storyboard({ ...partial, text: "Pan right instead." })).not.toEqual(shot);
    expect(storyboard({ ...partial, text: "No. Never " + camera })).not.toEqual(shot);
  });

  it("carries the author's words, style, exclusions and aspect into the actual render", () => {
    const take = guide({ idea: "um, like, a red sailboat at midnight without a cat or stars", aspect: "16:9", style: "natural" });
    const story = storyboard(take);
    expect(story).toMatchObject({
      scene: "voyage", color: "#e44d42", cat: false, night: true, stars: false,
      style: "natural", w: 1280, h: 720, title: "a red sailboat at midnight without a cat or stars",
    });
    expect(storyboard(take)).toEqual(story);
    expect(storyboard({ ...take, text: take.text + " Hold." }).seed).not.toBe(story.seed);
  });

  it("takes the camera note and reframing from the writer, without borrowing a second subject", () => {
    const camera = "Push in, keeping the boat on the left third.";
    const source = take("A boat in the northern lights").source;
    const result: Treatment = { source, writer: "qwen", camera, text: "A boat. " + camera + " A rocket passes above." };
    expect(storyboard(result)).toMatchObject({
      scene: "voyage", night: true, aurora: true, motion: "Push in", x: 1 / 3, w: 720, h: 1280,
    });
    const next = changeCamera(result, "Pull back, keeping the boat on the right third.");
    expect(storyboard(next)).toMatchObject({ motion: "Pull back", x: 2 / 3 });
    expect(storyboard({ ...next, edited: true, text: "Locked shot of a blue garden." }))
      .toMatchObject({ scene: "garden", motion: "Locked", x: .5, color: "#4796e3" });
  });
});
