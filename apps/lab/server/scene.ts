import { specifiesCamera } from "../src/flow/local.ts";

// Save the entire final direction. "No people apart from her. No rain."
// must survive even if a model shortens it to "No people."
const tail = /(?:[,.!?;]\s+|\n+)(?=(?:no|never|without|avoid|exclude|only|don't|don’t|do not|silent)\b)/i;
const fillers = /\b(?:um+|uh+|like|kinda|sorta|basically|idk|i (?:want|wanna|mean|dunno|don['’]t know)|you know|something|(?:can|could) we)\b/i;
const precise = /["“”‘«»]|(?:^|\s)'[^']+'|\b(?:no|not|never|without|avoid|only|exclude|don['’]t|zero|one|two|three|four|five|six|seven|eight|nine|ten|both|exactly)\b|\d/i;

/** Give the writer room to restate a rambling description. Keep descriptions
 * with literal constraints intact. The original is always available in Edit idea. */
export function sceneEditor(idea: string) {
  if (idea.length > 500 || idea.trim().split(/\s+/).length < 14 || !fillers.test(idea)) return;
  const split = tail.exec(idea);
  const subject = split ? idea.slice(0, split.index) : idea;
  const directions = split ? idea.slice(split.index + split[0].length).trim() : "";
  // Clocks can be respaced by the writer, e.g. "2am" becomes "2 AM".
  const clock = /\b\d{1,2}(?::\d{2})?\s*[ap]m\b/gi;
  const times = subject.match(clock) ?? [];
  if (precise.test(subject.replace(clock, "")) || specifiesCamera(subject)) return;

  return (scene: string) => {
    const opening = scene.trim();
    if (!opening || opening.length > 600) return;
    const compact = (s: string) => s.toLowerCase().replace(/\s/g, "");
    const clocks = new Set((opening.match(clock) ?? []).map(compact));
    if (!times.every(time => clocks.has(compact(time)))) return;
    if (!directions) return opening;
    // Replace a standalone paraphrase of the final restriction. A directive
    // embedded in the action is left alone and the user's words still win.
    const end = tail.exec(opening);
    const shot = end && !/[.!?]\s+\S/.test(opening.slice(end.index + end[0].length))
      ? opening.slice(0, end.index) : opening;
    if (!shot.trim()) return;
    return shot + (/[.!?]$/.test(shot) ? " " : ". ") + directions.charAt(0).toUpperCase() + directions.slice(1);
  };
}
