import { PROMPT_LIMIT } from "./brief.ts";
import type { Treatment } from "./draft.ts";
import { framing } from "./framing.ts";

export const placements = ["left", "center", "right"] as const;
export type Placement = typeof placements[number];
const phrase = {
  left: "on the left third",
  center: "in the center of the frame",
  right: "on the right third",
};

// Only modify a known camera direction. Never guess which part of the
// user's prose to change or append competing instructions to a shot.
const position = /\b(?:(?:just )?off[- ‑]cent(?:er|re)(?: to the (?:left|right))?|(?:left|right) of cent(?:er|re)|(?:in|on) the (?:left|right) third(?: of the frame)?|(?:in the cent(?:er|re) of|cent(?:ered|red) in) the frame)\b/i;
const conflict = /\b(?:left|right|cent(?:er|re)\w*|middle|sides?(?! light(?:ing)?\b)|symmetr\w*|corner\w*|either|both)\b/i;

// Once the user edits the script the old words can still be present,
// e.g. in "Do not …" or in dialogue. A substring alone is not a direction.
export function cameraStart(text: string, camera?: string) {
  if (!camera) return -1;
  const start = text.indexOf(camera);
  if (start < 0 || start !== text.lastIndexOf(camera)) return -1;
  const before = text.slice(0, start);
  const after = text.slice(start + camera.length);
  if (before.trim() && !/[.!?…。！？]["”'’»]?\s+$/.test(before)) return -1;
  if (after && !/^\s/.test(after)) return -1;
  if (after.trim() && !/[.!?…。！？]$/.test(camera)) return -1;
  const unquoted = before.replace(/"[^"]*"|“[^”]*”|«[^»]*»|‘[^’]*’|(?:^|\s)'[^']*'/g, "");
  if (/["“«‘]|(?:^|\s)'/.test(unquoted)) return -1;
  return start;
}

export function positions(result: Treatment) {
  const { camera, originalCamera = camera, text } = result;
  if (!camera || !originalCamera || result.clip) return;
  if (cameraStart(text, camera) < 0 || conflict.test(text.replace(camera, " "))) return;
  const base = framing(originalCamera);
  const match = originalCamera.match(position);
  // A vertical cue can coexist with a horizontal adjustment.
  const other = originalCamera.replace(position, "").replace(/\b(?:above|below) (?:the )?cent(?:er|re)\b/ig, "");
  if (conflict.test(other)) return;
  // For an unplaced subject, a known shot can take one new composition
  // sentence. For an explicit placement, keep every other word intact.
  if (!base && !/^Keep the (?:action|eyes) (?:just )?off center[, ]/i.test(originalCamera)) return;
  if (!match && !/[.!]$/.test(originalCamera)) return;

  const at = (side: Placement) => {
    if (side === base?.x) return originalCamera;
    return match ? originalCamera.replace(position, phrase[side])
      : originalCamera + " Place the subject " + phrase[side] + ".";
  };
  const notes = { left: at("left"), center: at("center"), right: at("right") };
  if (placements.some(p => text.length - camera.length + notes[p].length > PROMPT_LIMIT)) return;
  return notes;
}

export function changeCamera(result: Treatment, note: string): Treatment {
  if (!result.camera || !note || result.clip || result.camera === note) return result;
  if (cameraStart(result.text, result.camera) < 0) return result;
  const text = result.text.replace(result.camera, () => note);
  if (text.length > PROMPT_LIMIT) return result;
  const original = result.originalCamera ?? result.camera;
  return { ...result, text, camera: note, originalCamera: note === original ? undefined : original };
}
