// Literal cues for the illustrator's little wall screen. A drawing is made
// from a handful of reusable motifs, never from a second writing request.
export function sketch(idea: string) {
  const words = idea.toLowerCase()
    .replace(/"[^"]*(?:"|$)|“[^”]*(?:”|$)|‘[^’]*(?:’|$)|(?:^|\s)'[^']*(?:'|$)/g, " ")
    .replace(/\b(?:without|no|not|never|avoid|exclude|don['’]t)\b[^,.!?;]*/g, " ");
  const cat = /\b(?:cats?|kittens?|tabby)\b/.test(words);
  const aurora = /\b(?:auroras?|(?:northern|southern|polar) lights)\b/.test(words);
  const stars = /\b(?:stars?|starry|starlight|constellations?|galaxy)\b/.test(words);
  const night = aurora || stars || /\b(?:night|midnight|moon|moonlight|(?:0?[0-5]|12)(?::[0-5]\d)?\s*a\.?m)\b/.test(words);
  const subject = /\b(?:laundromats?|launderette|laundry|washers?|dryers?|washing machines?)\b/.test(words) ? "washer"
    : /\b(?:rockets?|spaceships?|space shuttle)\b/.test(words) ? "rocket"
    : /\b(?:sail(?:s|ing|boats?)?|boats?|canoes?|yachts?)\b/.test(words) ? "boat"
    : /\b(?:gardens?|flowers?|sunflowers?|petals?|tulips?|roses?|blossoms?)\b/.test(words) ? "garden"
    : cat ? "cat"
    : aurora || stars ? "sky"
    : "pencil";
  return { subject, cat, aurora, stars, night };
}
