import type { Treatment } from "../flow/draft.ts";
import { framing } from "../flow/framing.ts";
import { sceneText } from "../flow/local.ts";
import { cameraStart } from "../flow/placement.ts";
import { sketch, visualWords } from "../flow/sketch.ts";
import type { Shot } from "./shot.ts";
import { cast, firstColor, type Cast } from "./casting.ts";

export interface Story extends Omit<Shot, "t"> {
  scene: keyof typeof SCENES;
  words: string;
  title: string;
  cast: Cast;
  close: boolean;
}

export const SCENES = {
  laundry: "Laundromat", voyage: "Sailboat", flight: "Rocket", garden: "Garden",
  bookshop: "Bookshop", journey: "Landscape", title: "Animated title",
} as const;

export function subjectName(story: Story) {
  if (story.scene !== "journey") return SCENES[story.scene];
  const name = story.cast.actor ?? story.cast.place;
  return name[0]!.toUpperCase() + name.slice(1);
}

export function describe(story: Story) {
  return story.scene === "title" ? "Animated title" : "Illustrated short";
}

/** Only the picture description goes to the drawing worker. No provider,
 * clipboard, stored project, network URLs or executable model output. */
export function storyboard(result: Treatment): Story {
  const { text, camera, source } = result;
  const title = result.edited ? text.trim() : sceneText(source.idea.trim());
  const words = visualWords(title);
  const parts = cast(words);
  const { subject, cat, aurora, stars, night } = sketch(title);
  const scene = subject === "washer" ? "laundry"
    : subject === "rocket" ? "flight"
    : subject === "boat" ? "voyage"
    : subject === "bookshop" ? "bookshop"
    : parts.actor && (!cat || parts.journey) ? "journey"
    : subject === "garden" || cat ? "garden"
    : parts.scenery ? "journey" : "title";
  const approved = !!camera && cameraStart(text, camera) >= 0;
  const direction = approved ? framing(camera) : undefined;
  // A streamed shot can begin as soon as its camera note arrives. The
  // writer's final prose must not change the random seed halfway through.
  const plan = approved && !result.edited && (result.writer === "qwen" || result.recovered)
    ? title + "\n" + camera : text;
  const cues = plan.split(/[.?!\n]/).map(framing);
  const position = direction?.x ?? cues.find(c => c?.x)?.x;
  const y = direction?.y ?? cues.find(c => c?.y)?.y;
  const angle = direction?.angle ?? cues.find(c => c?.angle)?.angle;
  const motion = direction?.movement ?? cues.find(c => c?.movement)?.movement;
  const shot = direction?.shot ?? cues.find(c => c?.shot)?.shot;
  const tall = source.aspect === "9:16";
  const x = position === "left" ? 1 / 3 : position === "right" ? 2 / 3 : .5;
  // Repeatable art direction, including the writer's final direction.
  let seed = 0;
  for (let i = 0; i < plan.length; i++) seed = (Math.imul(31, seed) + plan.charCodeAt(i)) >>> 0;
  return {
    w: tall ? 720 : 1280, h: tall ? 1280 : 720, x, y, angle, style: source.style, stars, night: night || parts.fireflies, aurora, cat,
    cast: parts,
    scene, title, words, motion, close: shot === "Close up" || shot === "Macro", seed,
    color: firstColor(words) ?? (cat ? "#ef9243" : "#ed7046"),
  };
}
