import { describe, expect, it } from "vitest";
import { PROMPT_LIMIT, type Aspect, type Style } from "./brief.ts";
import { finishWithCamera, localDraft, specifiesCamera } from "./local.ts";

function draft(idea: string, style: Style = "auto", aspect: Aspect = "9:16") {
  return localDraft({ idea, style, aspect });
}

const sailing = "um, like, a little orange cat sailing under the northern lights";

describe("on-device Flow guide", () => {
  it("can use a completed camera note after interruption without replacing an explicit direction", () => {
    const brief = { idea: sailing, aspect: "16:9", style: "cinematic" } as const;
    const note = "A close-up of the boat from water level.";
    const result = finishWithCamera(brief, note);
    expect(result).toMatchObject({ source: brief, camera: note, writer: null });
    expect(result?.text).toContain(note);
    expect(result?.text).toContain("ear flicks");
    expect(finishWithCamera({ ...brief, idea: sailing + " with a static camera" }, note)).toBeUndefined();
    expect(finishWithCamera(brief, " ")).toBeUndefined();
    expect(finishWithCamera(brief, "a".repeat(PROMPT_LIMIT))).toBeUndefined();
  });

  it("turns a spoken idea into one framed action with a visible ending", () => {
    const prompt = draft(sailing);
    expect(prompt).toMatch(/^Open on a little orange cat sailing under the northern lights\./);
    expect(prompt).toMatch(/six-second shot in 9:16.*water level.*ear flicks.*bow parts its reflection/);
    expect(prompt).toMatch(/Water taps/);
    expect(prompt).not.toMatch(/music|score|soundtrack|dialogue|voiceover/i);
    expect(prompt.split(/\s+/).length).toBeLessThanOrEqual(90);
    expect(draft(sailing, "auto", "16:9")).toMatch(/16:9.*Track alongside/);
  });

  it.each([
    ["cinematic", "deep shadows"],
    ["miniature", "painted wood"],
    ["paper", "hand-cut paper"],
    ["natural", "available light"],
  ] as const)("applies the %s treatment to the same subject", (style, detail) => {
    const prompt = draft("Hey Flow, could you make me a short video of two foxes in snow?", style);
    expect(prompt).toContain("two foxes in snow.");
    expect(prompt).toContain(detail);
    expect(prompt).not.toMatch(/Hey Flow|could you/);
  });

  it("keeps dialogue and lettering exact and ignores scene cues inside quotes", () => {
    const idea = 'A woman says “Um, like, a little boat?” Her sign reads "NO RAIN".';
    const prompt = draft(idea);
    expect(prompt.startsWith(idea)).toBe(true);
    expect(prompt).not.toMatch(/water level|hull|drops meet|patter/);
    expect(draft("Like a bird, the dancer lifts her arms.")).toMatch(/^Like a bird/);
    expect(specifiesCamera('A cat says "Look at the camera"')).toBe(false);
    expect(specifiesCamera('A cat says "Wait." Static camera.')).toBe(true);
    expect(draft("Ok so like, a dancer with a silk fan.")).toMatch(/^Open on a dancer with a silk fan\./);
    expect(draft("I want a pencil to draw a cat.")).toMatch(/^I want a pencil to draw a cat\./);
    expect(draft('I wanna see a fox saying "ok so like, what?"')).toMatch(/^Open on a fox saying "ok so like, what\?"/);
  });

  it.each(["on the right third", "off-centre", "centered", "in the centre", "at the top left corner"])(
    "keeps a subject %s in the guide, full draft and recovery", placement => {
      const idea = "A cat " + placement + ".";
      const brief = { idea, style: "auto", aspect: "16:9" } as const;
      const camera = "Keep the cat on the left third.";
      expect(specifiesCamera(idea)).toBe(true);
      expect(specifiesCamera("A cat says “Meet me " + placement + ".”")).toBe(false);
      expect(localDraft(brief)).not.toContain("eyes just off center");
      expect(localDraft(brief, { camera })).not.toContain(camera);
      expect(finishWithCamera(brief, camera)).toBeUndefined();
    },
  );

  it("honors camera, audio, duration and exclusions in the idea", () => {
    const idea = "8s locked camera on a boat at night. Only distant bells. No subtitles.";
    const prompt = draft(idea, "natural");
    expect(prompt.startsWith(idea)).toBe(true);
    expect(prompt).not.toMatch(/six-second|water level|taps softly|music/i);
    expect(draft("A cup of coffee without steam.")).not.toMatch(/curl of steam|steam to rise/);
    expect(draft("A porcelain bowl without wood or brush marks.", "miniature")).not.toMatch(/painted wood|the brush marks/);
    expect(draft("A robot, no flowers or rain.")).not.toMatch(/leaf|patter/);
    expect(draft("A sailboat on a lake. Silent for ten seconds.")).not.toMatch(/six-second|taps softly/i);
  });

  it("chooses the workbench for a model being built and the launch pad for liftoff", () => {
    expect(draft("Um, I want a video of two agents making a rocket in a workshop."))
      .toMatch(/^Open on two agents.*brass task lamp/);
    expect(draft("A little rocket launching into the sky.")).toContain("ignition");
    expect(draft("Hesitation")).toContain("photograph");
  });

  it.each(["Un renard sans chapeau. Pancarte « Salut ! »", "Um gato laranja no mar.", "Un robot en la playa.", "夜空を見上げる猫。"])(
    "keeps unfamiliar speech in its original language", (idea) => expect(draft(idea)).toBe(idea),
  );

  it("budgets whole additions around the original idea, including a final exclusion", () => {
    const idea = "A boat. ".padEnd(PROMPT_LIMIT - 11, "x") + " No people.";
    expect(idea).toHaveLength(PROMPT_LIMIT);
    expect(draft(idea, "paper")).toBe(idea);
    const shorter = idea.slice(0, -90) + " No people.";
    const prompt = draft(shorter, "paper");
    expect(prompt.startsWith(shorter)).toBe(true);
    expect(prompt.length).toBeLessThanOrEqual(PROMPT_LIMIT);
    expect(prompt.endsWith(".")).toBe(true);
  });

  it("keeps the action and dialogue even when a workspace model only supplies a camera note", () => {
    const camera = "Follow the cat across the water.";
    const ending = "The tip of a paper sail dips into the water.";
    const text = localDraft({ idea: sailing, aspect: "16:9", style: "paper" }, { camera, ending });
    expect(text).toContain("orange cat sailing under the northern lights.");
    expect(text).toContain(camera + " " + ending);
    expect(text).not.toContain("One ear flicks");
    const locked = localDraft({ idea: 'Camera locked. The cat says "Really?"', aspect: "9:16", style: "auto" },
      { camera, ending });
    expect(locked).toContain('The cat says "Really?"');
    expect(locked).not.toContain(camera);
    expect(locked).toContain(ending);
    expect(draft("Um, can you make a video of a red umbrella? No people.")).toContain("umbrella. No people.");
    expect(draft('Could you make a video of a robot saying "Hello? No one?"? No captions.'))
      .toContain('"Hello? No one?" No captions.');
  });

  it("separates a writer’s directions from an unfamiliar scene without overriding a fixed shot", () => {
    const brief = { idea: "Static camera: snow", aspect: "9:16", style: "auto" } as const;
    const take = { camera: "Dolly toward the snow.", ending: "A flake settles." };
    expect(localDraft(brief, take)).toBe("Static camera: snow\nA flake settles.");
    expect(localDraft({ ...brief, idea: "La nevada" }, { camera: "Plano general.", ending: "Cae un copo." }))
      .toBe("La nevada\nPlano general. Cae un copo.");
  });
});
