import { describe, expect, it } from "vitest";
import { IDEA_LIMIT } from "../flow/brief.ts";
import { filmDraft } from "./projector.ts";

describe("the projector in Talk", () => {
  it.each(["Flow,", " Hey, Google Flow: ", "flow :"])("keeps a direct %s draft out of the assignment planner", (prefix) => {
    const scene = "A fox, a kite and a summer thunderstorm";
    expect(filmDraft(prefix + " " + scene + " ")).toEqual({ idea: scene, addressed: true });
  });

  it("keeps film assignments available to the crew and ignores unrelated uses of flow", () => {
    const idea = "Muse, make a short film about Mars";
    expect(filmDraft(idea)).toEqual({ idea, addressed: false });
    expect(filmDraft("Check the data flow")).toBeNull();
    expect(filmDraft("Review the video encoder")).toBeNull();
  });

  it.each(["Animate a dog chasing a ball", "generate a clip of a whale in space", "a movie about a fox"])(
    "offers the projector without taking over a regular message for %s", (idea) => {
      expect(filmDraft(idea)).toEqual({ idea, addressed: false });
      expect(filmDraft(idea, false)).toBeNull();
    });

  it("never turns an addressed scene into a simulator command when the projector is unavailable", () => {
    const scene = "Dot, launch the rocket";
    expect(filmDraft("Flow, " + scene, false)).toMatchObject({ idea: scene, addressed: true, hint: expect.any(String) });
    expect(filmDraft("Muse, make a short film", false)).toBeNull();
  });

  it("keeps empty and overlong scenes editable without silently truncating them", () => {
    expect(filmDraft("Hey Flow,")).toMatchObject({ addressed: true, hint: expect.any(String) });
    const longest = "a".repeat(IDEA_LIMIT);
    expect(filmDraft("Flow, " + longest)).toEqual({ idea: longest, addressed: true });
    expect(filmDraft("Flow, " + longest + "b")).toMatchObject({ idea: longest + "b", addressed: true, hint: expect.any(String) });
  });
});
