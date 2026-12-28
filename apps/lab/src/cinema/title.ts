import type { Brush, Shot } from "./shot.ts";
import type { Story } from "./story.ts";

const { sin, cos, PI } = Math;
const tau = 2 * PI;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
function smooth(x: number) {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
}

function type(c: Brush, s: Story & Shot) {
  const { title, words, w, h, t } = s;
  if (/\b(?:no|without|avoid) (?:words|text|lettering|titles?|captions?)\b/i.test(title)) return;
  const quote = title.match(/["“«]([^"”»]+)["”»]/)?.[1];
  const full = (quote ?? title).replace(/\s+/g, " ").trim();
  // Break unwieldy titles by grapheme, never in the middle of an emoji.
  const letters = typeof Intl.Segmenter !== "function" ? Array.from(full)
    : Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(full), item => item.segment);
  const heading = letters.length > 76 ? letters.slice(0, 75).join("").trimEnd() + "…" : full;
  const size = Math.min(w * .13, h * .125, (w < h ? 550 : 700) / Math.sqrt(Math.max(30, heading.length * 1.9)));
  c.font = (/\b(?:neon|cyber|future)\b/.test(words) ? "600 " : "") + size + "px Georgia, serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  const rows: string[] = [];
  let line = "";
  for (const word of heading.split(" ")) {
    const next = line ? line + " " + word : word;
    if (c.measureText(next).width < w * .79 || !line) line = next;
    else { rows.push(line); line = word; }
  }
  rows.push(line);
  const fade = 1 - smooth((t - .78) / .18);
  const y = h * .335;
  c.fillStyle = "#ffe4aa";
  c.shadowColor = "#05192d";
  c.shadowBlur = 10;
  for (let i = 0; i < rows.length; i++) {
    const show = smooth((t - .06 - i * .048) / .19);
    c.globalAlpha = show * fade;
    c.fillStyle = i % 2 ? "#ffe6bf" : "#fff9e8";
    const dy = (i - (rows.length - 1) / 2) * size * 1.15;
    c.fillText(rows[i]!, w / 2, y + dy + size * (1 - show) / 2, w * .83);
  }
  c.shadowBlur = 0;
  c.globalAlpha = 1;
}

/** For subjects outside our illustration sets the shutter offers a title
 * sequence. The user's line becomes the title over a moving landscape. */
export function drawTitle(c: Brush, s: Shot & Story) {
  const { w, h, t, seed, words, night, color } = s;
  let state = seed || 1;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rain = /\b(?:rain\w*|storm\w*|showers?)\b/.test(words);
  const snow = /\b(?:snow\w*|winter|ice|blizzard)\b/.test(words);
  const city = /\b(?:cit\w*|tokyo|york|paris|train|cab|taxi|car|town|skyscraper\w*|neon|street\w*)\b/.test(words);
  const ocean = /\b(?:sea|ocean|surf\w*|beach|wave\w*)\b/.test(words);
  const dark = night || rain || city;
  const horizon = h * .695;
  const moon = w * (s.x === .5 ? .625 : s.x) + 15 * cos(t * PI);
  const rise = horizon - h * (.05 + .115 * smooth(t));
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#07162b");
  sky.addColorStop(.53, dark ? "#103453" : "#335672");
  sky.addColorStop(.81, rain ? "#326584" : dark ? "#278193" : "#dc806a");
  sky.addColorStop(1, snow ? "#b2e8e7" : dark ? "#69dac9" : "#ffd989");
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  const aura = c.createRadialGradient(moon, rise, 0, moon, rise, 297);
  aura.addColorStop(0, "#fff3b895");
  aura.addColorStop(.27, color + "62");
  aura.addColorStop(1, color + "00");
  c.fillStyle = aura;
  c.fillRect(0, 0, w, horizon);
  c.fillStyle = "#fff1bf";
  c.beginPath();
  c.arc(moon, rise, s.stars ? 30 : 68, 0, tau);
  c.fill();
  if (!rain) {
    for (let i = 0; i < 176; i++) {
      const x = random() * w;
      const y = random() * rise;
      c.globalAlpha = .46 + .33 * cos(i + 11 * t);
      c.fillRect(x + t * (i % 7), y, 1.2 + i % 2, 1.2 + i % 2);
    }
    c.globalAlpha = 1;
  }
  for (const [layer, fill] of ["#27496496", "#143453cb", "#0b2037"].entries()) {
    const shift = (layer + 1) * t * 32;
    c.fillStyle = fill;
    for (let x = -shift; x < w; ) {
      if (city) {
        const width = 14 + random() * 52;
        const height = (random() * .15 + .012) * h * (1 - .18 * layer);
        c.fillRect(x, horizon - height, width + 1, height + 2);
        c.fillStyle = (layer === 2 ? color : "#ffdc8f") + "b9";
        for (let row = 4; row < height; row += 12) {
          for (let p = 5; p < width - 5; p += 8) if (random() < .37) c.fillRect(x + p, horizon - row, 4, 5);
        }
        c.fillStyle = fill;
        x += width;
      } else {
        const width = w * (.16 + random() * .21);
        const peak = horizon - (ocean ? .009 : .06 + .105 * Math.abs(x + width / 2 - moon) / w) * h * (1.6 - .33 * layer) * (.2 + random());
        c.beginPath();
        c.moveTo(x - width * .75, horizon + 2);
        c.lineTo(x + width * .42, peak);
        c.lineTo(x + width * 1.6, horizon + 2);
        c.fill();
        x += width * .72;
      }
    }
  }
  const water = c.createLinearGradient(0, horizon, 0, h);
  water.addColorStop(0, dark ? "#258091" : "#e59068");
  water.addColorStop(.23, "#18465e");
  water.addColorStop(1, "#061426");
  c.fillStyle = water;
  c.fillRect(0, horizon, w, h - horizon);
  for (let i = 0; i < 640; i++) {
    const k = random() ** 1.7;
    const light = i % 4 === 0;
    const len = 4 + (3 + k * 42) * random();
    const x = (light ? moon + (random() - .5) * (72 + 210 * k) : w * random()) + sin(i + 14 * t) * (2 + 18 * k);
    const y = horizon + (h - horizon) * k + sin(t * 24 + i) * k * 6;
    c.fillStyle = light ? "#fff1af" : "#70c0d7";
    c.globalAlpha = (.45 + cos(i + 16 * t) * .32) * (1 - k) * (light ? 1 : .55);
    c.fillRect(x - len / 2, y, len, 1 + k * 2);
  }
  c.globalAlpha = 1;
  // A paper lantern catches the light and drifts past the lens.
  if (!rain && !snow) for (let i = 0; i < 14; i++) {
    const scale = i === 0 ? 2.1 : .22 + random() * .72;
    const x = (i % 2 ? .96 : .04) * w + (i % 2 ? -1 : 1) * w * random() * .18 + sin(i + t * 4) * 30;
    const y = h * (i ? 1.01 - .45 * random() : 1.21) - t * (.4 + scale * .23) * h;
    c.save();
    c.translate(x, y);
    c.rotate(.17 * sin(i + t * 7));
    c.scale(scale, scale);
    c.fillStyle = color;
    c.shadowBlur = 15 * scale;
    c.shadowColor = color;
    c.beginPath();
    c.roundRect(-18, -27, 36, 50, [12, 12, 6, 6]);
    c.fill();
    c.fillStyle = "#ffefa2";
    c.fillRect(-13, 14, 26, 8);
    c.fillRect(-10, -21, 2, 30);
    c.restore();
  }
  if (rain || snow) {
    c.fillStyle = snow ? "#ffffffac" : "#beeefe4c";
    for (let i = 0; i < 350; i++) {
      const x = random() * w + 8 * sin(i + t * 12);
      const y = (random() + t * (rain ? 4 : .6) * (random() + .7)) % 1 * h;
      const size = 1 + i % 3;
      c.fillRect(x, y, size, rain ? size * 6 : size);
    }
  }
  type(c, s);
}
