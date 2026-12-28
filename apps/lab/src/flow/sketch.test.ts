import { describe, expect, it } from "vitest";
import { sketch } from "./sketch.ts";

describe("wall sketch", () => {
  it("adds cues as a sentence unfolds", () => {
    expect(sketch("An orange cat").subject).toBe("cat");
    expect(sketch("An orange cat sailing")).toMatchObject({ cat: true, subject: "boat", night: false });
    expect(sketch("An orange cat sailing under the northern lights."))
      .toMatchObject({ cat: true, subject: "boat", aurora: true, night: true });
    expect(sketch("A canoe at noon")).toMatchObject({ cat: false, subject: "boat", night: false });
  });

  it("treats time and stars as independent cues", () => {
    expect(sketch("Laundromat at 2 a.m.")).toMatchObject({ subject: "washer", stars: false, night: true });
    expect(sketch("A laundromat at 02:00 AM without stars")).toMatchObject({ stars: false, night: true });
    expect(sketch("A dryer full of stars")).toMatchObject({ subject: "washer", stars: true });
    expect(sketch("I am looking at my flower garden")).toMatchObject({ subject: "garden", night: false });
    expect(sketch("Spaceships in the moonlight")).toMatchObject({ subject: "rocket", night: true });
  });

  it("leaves unfamiliar words, dialogue and exclusions to the pencil", () => {
    for (const idea of ["cathedral", "A logo saying “ROCKET”", "No flowers or stars", "春風", "A sign reading 'laundry"]) {
      expect(sketch(idea).subject).toBe("pencil");
    }
    expect(sketch("Sailboat without a cat, at night")).toMatchObject({ subject: "boat", cat: false, night: true });
  });
});
