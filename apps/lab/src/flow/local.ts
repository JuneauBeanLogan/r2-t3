import { PROMPT_LIMIT, STYLES, type FlowBrief, type Style } from "./brief.ts";

const LOOK: Record<Style, string> = {
  auto: "",
  cinematic: "Let a narrow strip of light rake across the foreground. Keep detail in the deep shadows.",
  miniature: "Build a tabletop set in painted wood. A shallow plane of focus picks out the brush marks.",
  paper: "Stack hand-cut paper on thin spacers. Low side light traces each cut edge with a hairline shadow.",
  natural: "Use available light. Let the exposure settle naturally as the brightest detail passes.",
};

// Only peel off introductions. Everything from the first scene word onward,
// including lettering, hesitations in dialogue and exclusions, is the user's.
export function sceneText(input: string) {
  let text = input;
  for (;;) {
    const next = text
      .replace(/^(?:ok(?:ay)?\s+)?so\s+like[,….!—\s]+/i, "")
      .replace(/^(?:ok(?:ay)?|hey)\s+(?=so[,….!—\s]|(?:can|could|would) you )/i, "")
      .replace(/^(?:u+m+|u+h+|erm+|hmm+)[,….!—\s]+(?:like[,\s]+)?/i, "")
      .replace(/^(?:hey|like|so|okay|ok|you know)[,….!—]+\s*/i, "")
      .replace(/^(?:hey[,\s]+)?(?:google flow|flow|r2-t3|claude|gemini)[,:](?!\s*["'“‘])\s*/i, "")
      .replace(/^(?:i want|i[’']d like|i would like) (?:to (?:see|film) )?(?!(?:an?|the) [\w-]+(?: [\w-]+){0,2} to \w)/i, "")
      .replace(/^i wanna (?:see|film) /i, "")
      .replace(/^(?:(?:can|could|would) you (?:please )?|please |to )?(?:make|generate|create|show|give|shoot)(?: me)? (?=(?:a |an )?(?:short |little )?(?:video|clip|film|animation|movie) )/i, "")
      .replace(/^(?:a |an )?(?:short |little )?(?:video|clip|animation|movie|short film) (?:of|about|where|showing|featuring) /i, "")
      .trimStart();
    if (!next || next === text) return text;
    text = next;
  }
}

function outsideQuotes(text: string) {
  return text.replace(/"[^"]*"|“[^”]*”|‘[^’]*’|«[^»]*»|(?:^|\s)'[^']*'/g, " ").trim();
}

export function specifiesCamera(text: string) {
  const cues = outsideQuotes(text).replace(/[-‐‑–—\s]+/g, " ");
  // Placement is a framing decision even when the word “camera” is absent.
  if (/\b(?:(?:left|right|lower|upper|bottom|top) (?:third|corner)|(?:on|at|to|in) (?:the )?(?:left|right|cent(?:er|re)|middle)|(?:off|above|below|of) cent(?:er|re)|cent(?:ered|red)|dead cent(?:er|re))\b/i.test(cues)) return true;
  return /\b(?:camera|frame|framing|lens|angle|static|locked|tripod|drone|aerial|pov|zoom\w*|close[ -]?up|macro|wide shot|pan(?:s|ning)?|tilt\w*|track\w*|dolly|push in|overhead|still|fixed)\b/i.test(cues);
}

interface Direction {
  framing: string;
  action: string;
  sound?: string;
}

function direction(scene: string, tall: boolean): Direction | undefined {
  if (/\b(?:sail(?:s|ing|boat)?|boats?|canoe|kayak|yacht)\b/i.test(scene)) {
    const aurora = /northern lights|aurora/i.test(scene);
    const cat = /\b(?:cat|kitten|tabby)\b/i.test(scene);
    return {
      framing: tall
        ? "Float at water level, the bow low in the frame with sky stretching above it."
        : "Track alongside at water level, leaving open water ahead of the bow.",
      action: (cat ? "One ear flicks in the breeze. " : "") + (aurora
        ? "A green ribbon of sky spills across the water. End as the bow parts its reflection in two."
        : "A ripple lifts the bow. A glint travels along the hull and breaks into beads of light."),
      sound: "Water taps softly against the hull.",
    };
  }
  if (/\b(?:northern lights|aurora)\b/i.test(scene)) return {
    framing: tall ? "Keep the horizon low to leave a tall column of open sky." : "Hold a wide view with a narrow strip of land below.",
    action: "A faint arc gathers into a curtain of light. One fold brightens, ripples along its length and fades back into the stars.",
  };
  if (/\b(?:coffee|espresso|cappuccino|latte|tea|cocoa)\b/i.test(scene) && !/\b(?:iced?|cold|beans?)\b/i.test(scene)) return {
    framing: tall ? "Frame the rim low, with room for steam to rise." : "Look across the rim toward a band of window light.",
    action: "A thin curl of steam catches the light, doubles back on itself and disappears.",
  };
  if (/\b(?:rocket|spaceship)\b/i.test(scene) && /\b(?:liftoff|launch\w*|lifts? off|taking off|blasting off)\b/i.test(scene)) return {
    framing: tall ? "Look up from the foot of the launch pad." : "Hold a wide view from well beyond the pad.",
    action: "A flare lights the ground from below. The craft lifts clear, leaving its shadow behind in the smoke.",
    sound: "The low rumble reaches us a beat after ignition.",
  };
  if (/\b(?:rain|raining|rainy|drizzle|raindrops?)\b/i.test(scene)) return {
    framing: tall ? "Keep a wet edge in the lower third and the rain backlit above it." : "Look along a wet edge into the light.",
    action: "Two drops meet, hang for a moment, then fall together. Hold on the small ring they leave below.",
    sound: "A single distinct plip rises above the patter.",
  };
  if (/\b(?:garden|flowers?|petals?|tulips?|roses?|blossoms?)\b/i.test(scene)) return {
    framing: tall ? "Start at stem height and tilt up slowly." : "Slide sideways behind a soft blur of leaves.",
    action: "A breeze turns the nearest leaf translucent in the light. Let it spring back and settle.",
    sound: "Leaves brush together once.",
  };
  if (/\b(?:workshop|wood ?shop|workbench|office|desks?)\b/i.test(scene)) return {
    framing: tall ? "Look over the near edge of the work surface." : "Glide past the edge of the desk, keeping the far side in focus.",
    action: "Under a brass task lamp, a shadow travels across the grain of the desk. Hold until it slips over the edge.",
  };
  if (/\b(?:cats?|kittens?|dogs?|pupp(?:y|ies)|fox(?:es)?|rabbit|deer|wolves|wolf)\b/i.test(scene)) return {
    framing: tall ? "Stay at eye level with a sliver of foreground below the chin." : "Keep the eyes just off center, with room in the direction of the gaze.",
    action: "One ear turns first. A small shift of the head brings a pinpoint of reflected light into the eye.",
  };
  if (/\b(?:danc(?:er|ers|es|ing)|walking|running|cyclist|skate\w*|sprint\w*)\b/i.test(scene)) return {
    framing: tall ? "Follow at waist height, keeping the feet just in frame." : "Travel alongside, leaving room ahead for the movement.",
    action: "A long shadow reaches a band of light first. Let the light pass across the face and fall away behind.",
  };
  if (/^(?:a (?:sense|feeling) of )?(?:longing|hesitation|hesitancy|uncertainty|saying goodbye|letting go|nostalgia)[.!?]?$/i.test(scene)) return {
    framing: tall ? "Look straight down at a hand above a well-worn photograph." : "Look along a table at a hand holding a faded photograph.",
    action: "The thumb lingers over a crease, then lifts. A strip of afternoon sun fills the space where it was.",
  };
}

interface Take {
  camera: string;
  ending?: string;
  scene?: string;
}

/** Recover only a complete direction that made it into the bounded prompt.
 * This runs after an explicit choice and never asks the model a second time. */
export function finishWithCamera(brief: FlowBrief, camera: string) {
  if (!camera.trim() || specifiesCamera(brief.idea)) return;
  const text = localDraft(brief, { camera });
  if (text.includes(camera)) return { text, source: brief, writer: null, camera, recovered: true };
}

export function guide(brief: FlowBrief) {
  return { ...compose(brief), source: brief, writer: null };
}

export function localDraft(brief: FlowBrief, take?: Take): string {
  return compose(brief, take).text;
}

/** Always use the original idea to determine camera, timing and exclusions,
 * even if the writer also provides a polished opening. */
function compose({ idea, aspect, style }: FlowBrief, take?: Take): { text: string; camera?: string } {
  const raw = idea.trim().slice(0, PROMPT_LIMIT).replace(/[\uD800-\uDBFF]$/, "");
  const cleaned = sceneText(raw);
  const cues = outsideQuotes(cleaned);
  const tall = aspect === "9:16";
  const notes = direction(cues, tall);
  const camera = specifiesCamera(cleaned);
  // Keep unfamiliar speech intact. A local rule book cannot translate it.
  if (/^(?:un|une|una|uno|el|la|las|los|le|les|der|die|das|ein|eine)\s/i.test(cues) ||
      (!notes && !/^(?:a|an)\s|\b(?:the|of|and|with|under|over|through|from|into|on|my|you|says?|in a|rocket|sunset|robots?|agents?)\b/i.test(cues))) {
    if (!take) return { text: raw };
    return { text: append(raw + (/[.!?…。！？][”"’']?$/.test(raw) ? "" : "\n"), [!camera && take.camera, take.ending]) };
  }

  const text = /\b(?:can|could|would) you /i.test(raw) && cleaned !== raw
    ? cleaned.replace(/"[^"]*"|“[^”]*”|‘[^’]*’|«[^»]*»|(?:^|\s)'[^']*'|\?(?=\s+(?:no|please|without)\b|$)/gi,
      (part, offset: number) => {
        if (part !== "?") return part;
        return /[.!?…]["'”’»]$/.test(cleaned.slice(0, offset)) ? "" : ".";
      })
    : cleaned;
  const duration = /\d+\s*[-–]?\s*(?:s|m|secs?|mins?|seconds?|minutes?|hours?)\b|\b(?:seconds?|minutes?|hours?|duration)\b|\b0{1,2}:\d\d\b/i.test(cues);
  const ratio = /\b[1-9]\d*\s*:\s*\d+\b/.test(cues);
  const sound = /\b(?:sound\w*|music|song|score|voices?|voiceover|audio|silent|silence|mute|quiet|whispers?|says?|hear|noise|dialogue|narration|only|sfx|bells?|footsteps)\b/i.test(cues);
  const exclusion = /\b(?:no|never|without|avoid|exclude|don['’]t|do not)\b(?! (?:cuts?|music|sound|audio|subtitles|dialogue|text|captions|logos?|voiceover)\b)/i.test(cues);
  const opening = !camera && /^(?:a|an|the|two|three)\s/.test(text) ? "Open on " : "";
  const timing = duration ? "" : /\b(?:cut|cuts|montage)\b/i.test(cues) ? "Six seconds" : "One continuous six-second shot";
  const format = timing + (ratio ? "" : timing ? " in " + aspect : "Frame for " + aspect);
  const framing = tall ? "Compose in depth, with the action just above center." : "Keep the action off center with room to move.";
  const shot = !camera && (take?.camera ?? (!exclusion && notes ? notes.framing : framing));
  const extras = [
    format && format + ".",
    exclusion && style !== "auto" ? STYLES[style] + " style." : LOOK[style],
    shot,
    take?.ending ?? (!exclusion && (notes?.action ?? "Hold for a beat as the last movement settles and the smallest details come into focus.")),
    !take && !sound && !exclusion && notes?.sound,
  ];
  const start = take?.scene || opening + text;
  const first = start + (/[.!?…][”"’']?$/.test(start) ? "" : ".");
  const prompt = append(first.length <= PROMPT_LIMIT ? first : text, extras);
  return { text: prompt, camera: shot && prompt.includes(shot) && !text.includes(shot) ? shot : undefined };
}

function append(base: string, extras: Array<string | false | undefined>) {
  let draft = base;
  for (const sentence of extras) {
    if (sentence && draft.length + sentence.length + 1 <= PROMPT_LIMIT) draft += (draft.endsWith("\n") ? "" : " ") + sentence;
  }
  return draft;
}
