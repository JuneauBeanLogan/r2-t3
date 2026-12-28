import { specifiesCamera } from "../src/flow/local.ts";

// Save the entire final direction. "No people apart from her. No rain."
// must survive even if a model shortens it to "No people."
const tail = /(?:[,.!?;]\s+|\n+)(?=(?:no|never|without|avoid|exclude|only|don't|don’t|do not|silent)\b)/i;
const fillers = /\b(?:um+|uh+|like|kinda|sorta|basically|idk|i (?:want|wanna|mean|dunno|don['’]t know)|you know|something|(?:can|could) we)\b/i;
const precise = /["“”‘«»]|(?:^|\s)'[^']+'|\b(?:no|not|never|without|avoid|only|exclude|don['’]t|zero|one|two|three|four|five|six|seven|eight|nine|ten|both|exactly)\b|\d/i;

const clock = /\b(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*([ap])\.?m\b/gi;
const hours = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];

// A small writer can spell out "2am" as "at two in the morning". Compare
// the clocks in order, without replacing words in the actual draft. Only
// accept a spelled hour in a time phrase, never a count of objects.
function clockSequence(text: string) {
  const normalized = text.toLowerCase().replace(
    /\b(?:at|by|from|until) ([a-z]+|\d{1,2})(?: o['’]clock)? in the (morning|afternoon|evening)\b/g,
    (phrase, word: string, period: string) => {
      const hour = Number(word) || hours.indexOf(word) + 1;
      if (!hour || hour >= 12) return phrase;
      return hour + (period === "morning" ? "am" : "pm");
    },
  );
  return Array.from(normalized.matchAll(clock), ([, hour, minute, period]) =>
    Number(hour) + ":" + (minute ?? "00") + period).join(",");
}

/** Give the writer room to restate a rambling description. Keep descriptions
 * with literal constraints intact. The original is always available in Edit idea. */
export function sceneEditor(idea: string) {
  if (idea.length > 500 || idea.trim().split(/\s+/).length < 14 || !fillers.test(idea)) return;
  const split = tail.exec(idea);
  const subject = split ? idea.slice(0, split.index) : idea;
  const directions = split ? idea.slice(split.index + split[0].length).trim() : "";
  if (precise.test(subject.replace(clock, "")) || specifiesCamera(subject)) return;
  const times = clockSequence(subject);

  return (scene: string) => {
    const opening = scene.trim();
    if (!opening || opening.length > 600) return;
    // Replace a standalone paraphrase of the final restriction. A directive
    // embedded in the action is left alone and the user's words still win.
    const end = directions && tail.exec(opening);
    const shot = end && !/[.!?]\s+\S/.test(opening.slice(end.index + end[0].length))
      ? opening.slice(0, end.index) : opening;
    if (!shot.trim() || clockSequence(shot) !== times) return;
    if (!directions) return opening;
    return shot + (/[.!?]$/.test(shot) ? " " : ". ") + directions.charAt(0).toUpperCase() + directions.slice(1);
  };
}
