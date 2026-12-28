// A few literal directions are enough to draw a useful camera diagram.
// Omit an axis or label when its cues disagree. The note always takes priority.
function single<T extends string>(note: string, cues: Record<T, RegExp>): T | undefined {
  const matches = (Object.keys(cues) as T[]).filter(key => cues[key].test(note));
  return matches.length === 1 ? matches[0] : undefined;
}

// Look for camera instructions, not a pan left on the stove or a hand
// pushing a button. Only the constant patterns below go into this RegExp.
function direction(verb: RegExp) {
  return new RegExp("(?:^|[;:,.] |\\b(?:camera|lens|slow|slowly|gently|then|and) )(?:" + verb.source + ")\\b");
}

const moves = {
  Locked: /\b(?:(?:camera|frame|shot) (?:is |remains |stays )?(?:locked|still|static|fixed)|(?:static|fixed|locked) (?:\w+ ){0,2}(?:shot|view|frame|camera|close up)|locked off)\b/,
  "Pan left": direction(/pan(?:s|ning)? (?:slowly )?(?:to the )?left/),
  "Pan right": direction(/pan(?:s|ning)? (?:slowly )?(?:to the )?right/),
  "Tilt up": direction(/tilt(?:s|ing)? (?:slowly )?up(?:wards?)?/),
  "Tilt down": direction(/tilt(?:s|ing)? (?:slowly )?down(?:wards?)?/),
  "Push in": direction(/push(?:es|ing)? in|dolly (?:in|forward)/),
  "Pull back": direction(/pull(?:s|ing)? back|dolly (?:out|backward)/),
  "Zoom in": direction(/zoom(?:s|ing)? in/),
  "Zoom out": direction(/zoom(?:s|ing)? out/),
  Track: /\b(?:tracking shot|camera tracks)\b|^(?:slowly )?track\b/,
};

export function framing(text: string) {
  const note = text.toLowerCase()
    .replace(/\b['’]s\b/g, "")
    .replace(/[-‐‑–—\s]+/g, " ")
    .replace(/\bcentre\b/g, "center").trim();
  // Quoted dialogue, exclusions and alternate takes can reverse the meaning of a keyword.
  if (/["'‘’“”«»`?]|\b(?:no|not|never|without|avoid\w*|exclud\w*|skip\w*|omit\w*|refrain\w*|neither|nor|non|instead|rather|except|or|if)\b/.test(note)) return;

  const x = single(note, {
    center: /\b(?:centered in (?:the )?frame|(?:center|middle) of (?:the )?frame)\b/,
    left: /\b(?:left third|left of center|off center to the left|(?:upper|lower) left corner)\b/,
    right: /\b(?:right third|right of center|off center to the right|(?:upper|lower) right corner)\b/,
  });
  const y = single(note, {
    high: /\b(?:(?:top|upper) third|above (?:the )?(?:horizontal )?center(?:line)?|high in (?:the )?frame|upper (?:left|right) corner)\b/,
    low: /\b(?:(?:bottom|lower) third|below (?:the )?(?:horizontal )?center(?:line)?|low in (?:the )?frame|lower (?:left|right) corner)\b/,
  });
  const angle = single(note, {
    "Eye level": /\beye level\b/,
    "Water level": /\bwater level\b/,
    Ground: /\b(?:floor|ground) level\b/,
    "Low angle": /\blow angle\b/,
    "High angle": /\bhigh angle\b/,
    Overhead: /\b(?:overhead (?:shot|view|camera)|top down|directly overhead)\b/,
    Aerial: /\baerial (?:shot|view)\b/,
  });
  const shot = single(note, {
    "Close up": /\bclose up\b/,
    Wide: /\bwide (?:angle |static )?(?:shot|view|frame)\b/,
    Medium: /\bmedium shot\b/,
    Macro: /\bmacro (?:shot|view|lens)\b/,
  });
  const movement = /\b(?:left to right|right to left|up and down)\b/.test(note) ? undefined : single(note, moves);
  if (!x && !y && !angle && !shot && !movement) return;
  return { x, y, angle, shot, movement };
}
