import { box, cat, disc, ease, glint, glow, grade, noise, shape, vignette } from "./paint.ts";
import type { Brush, Shot } from "./shot.ts";
import type { Story } from "./story.ts";

type Take = Shot & Story;
const { sin, cos } = Math;
const dark = "#160f25";
const cream = "#fff5cc";
const amber = "#ffc766";

// The moon window is one plane behind the bookcases. Each binding catches
// the travelling pool of candlelight at a different point in the shot.
function shelves(c: Brush, s: Take, zoom: number, x: number, y: number, light: number) {
  const { seed, w, h, night, t } = s;
  c.save();
  c.translate(x * .84 + w * .08, y);
  c.scale(zoom, zoom);
  const arch = h > w ? -562 : -269;
  const sky = grade(c, 0, arch - 191, 0, 0, night ? "#0a133f" : "#253365", night ? "#366190" : "#b77581", "#ed8d57");
  c.save();
  c.beginPath();
  c.arc(0, arch, 184, Math.PI, Math.PI * 2);
  c.lineTo(184, 0);
  c.lineTo(-184, 0);
  c.closePath();
  c.fillStyle = sky;
  c.fill();
  c.lineWidth = 14;
  c.strokeStyle = "#996345";
  c.stroke();
  c.clip();
  if (s.aurora) glow(c, 105, arch + 61, 205, "#49ead578", 50);
  glow(c, 65, arch - 85, 119, "#fca87b6b");
  disc(c, 65, arch - 85, 34, cream);
  for (let i = 0; i < (s.stars ? 56 : 19); i++) {
    glint(c, noise(i * 32 + seed) * 340 - 170, arch - 166 + noise(i + seed) * 245, 3 + 2 * sin(t * 8 + i), cream);
  }
  for (let j = -6; j < 7; j++) {
    const top = arch + 48 + 131 * noise(32 * j);
    box(c, j * 32, top, 33, 660, 0, "#352747");
    box(c, j * 32 + 6, top + 9, 8, 11, 0, amber);
  }
  for (const dx of [-110, 0, 110]) box(c, dx - 5, arch - 198, 10, 800, 0, dark);
  box(c, -200, arch + 9, 400, 13, 0, dark);
  c.restore();

  const tones = s.style === "paper" ? ["#d82a41", "#bad4b9", "#1b8aa0", "#ffbf56", s.color]
    : s.style === "natural" ? ["#8b4b2e", "#bd7541", "#7b3d53", "#675340", s.color]
    : ["#bd5431", "#a73940", "#297073", "#41597a", "#cca24c", "#6f4459", s.color];
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    for (let row = 0; row * 134 < y / zoom; row++) {
      const base = -134 * row;
      let dx = 200;
      for (let j = 0; dx < 910; j++) {
        const id = seed + row * 99 + j * side;
        const width = 17 + Math.floor(noise(id) * 24);
        const height = Math.floor(70 + noise(id + 17) * 44);
        const onset = .16 + Math.hypot(dx * side + 261, base + 210) / 1450;
        const hit = ease(onset, onset + .13, t);
        const top = base - height - 11 - sin(hit * Math.PI) * 10;
        const color = tones[Math.floor(noise(id + 4) * tones.length)] ?? s.color;
        c.globalAlpha = .27 + hit * .65;
        box(c, dx, top, width - 2, height, 2, color);
        box(c, dx + 3, top, 3, height, 0, "#ffdfa231");
        box(c, dx + 1, top + 9, width - 4, 2, 0, amber);
        box(c, dx + 1, top + height - 9, width - 4, 2, 0, amber);
        if (width > 28) disc(c, dx + width / 2, top + 29, 4, amber, 6);
        dx += width;
      }
      c.globalAlpha = 1;
      box(c, 185, base - 11, 710, 14, 0, "#743a2e");
      box(c, 185, base - 11, 710, 3, 0, "#d18751");
    }
    box(c, 187, -984, 12, 1000, 0, "#65302d");
    c.restore();
  }
  c.restore();
  box(c, 0, 0, w, h, 0, "rgba(7,13,38," + (.54 - light * .34) + ")");
}

function candle(c: Brush, s: Take, light: number) {
  const { t } = s;
  c.save();
  c.translate(-260, -48);
  const brass = grade(c, -68, 0, 66, 0, "#8f3f22", "#ffa543", "#ffed9c", "#ab5d23", "#e79936");
  disc(c, 0, 4, 104, "#301324a8", 20);
  disc(c, 0, 0, 78, brass, 18);
  disc(c, 0, -3, 72, "#653424", 12);
  box(c, -42, -151, 84, 147, 8, grade(c, -43, 0, 44, 0, "#b9724f", "#ffd48a", "#fffae1", "#ffa34a"));
  disc(c, 0, -150, 42, cream, 10);
  box(c, -37, -150, 11, 47, 6, cream);
  box(c, -21, -148, 7, 23, 4, cream);
  disc(c, 0, -151, 21, amber, 6);
  box(c, -2, -169, 4, 19, 2, "#78342e");
  c.translate(0, -160);
  c.globalAlpha = light;
  glow(c, 0, -16, 188 + 11 * cos(t * 47), "#ff8116c3");
  c.rotate(.09 * sin(t * 40) + .13 * cos(t * 29));
  c.scale(light, light * (1 + .085 * cos(t * 47)));
  shape(c, "M-12-39Q3-61-3-85C26-52 40 10 0 6Q-33 0-12-39Z", "#ffb127");
  shape(c, "M0-54C-7-27-25-3 0 5Q23-2 0-54Z", "#fffef2");
  c.restore();
}

function cup(c: Brush, s: Take) {
  c.save();
  c.translate(249, -48);
  disc(c, 0, 9, 106, "#271027ab", 18);
  disc(c, 0, 0, 92, "#ffce93", 16);
  disc(c, 0, -3, 78, "#bc704f", 11);
  shape(c, "M45-70C118-102 112-10 45-23", null, "#ffd88c", 13);
  shape(c, "M-62-90Q-62 4 0 4Q62 4 62-90Z", grade(c, -60, 0, 61, 0, "#ffca76", s.color, "#5c2a37"));
  disc(c, 0, -90, 62, cream, 15);
  disc(c, 0, -89, 55, /\btea\b/.test(s.words) ? "#94421c" : "#411827", 11);
  glint(c, -12, -46, 14, cream);
  for (let i = 0; i < 3; i++) {
    const x = i * 24 - 26;
    const wave = 20 * sin(s.t * 17 + i);
    c.beginPath();
    c.moveTo(x, -90);
    c.bezierCurveTo(x + wave, -139, x - wave * 2, -163, x + wave, -240);
    c.strokeStyle = grade(c, x, -90, x, -240, "#ffeec600", "#ffeec667", "#ffeec600");
    c.lineWidth = 6 + i * 4;
    c.stroke();
  }
  c.restore();
}

// A little shop folds upright from the spine, like a paper pop-up.
function book(c: Brush, s: Take) {
  const { t } = s;
  const open = ease(.27, .68, t);
  const warm = ease(.56, .8, t);
  const door = ease(.73, .94, t);
  disc(c, 0, 28, 211, "#301324aa", 25);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    shape(c, "M0 36L196 29L144-71L0-54Z", "#8e3130");
    shape(c, "M0 11L184 1V21Q70 8 0 32Z", "#da995d");
    shape(c, "M0 14Q87-20 185 3L134-79Q49-94 0-62Z", grade(c, 0, 0, 149, 0, "#ab5732", "#ffeabe", cream, "#ffdfa0"));
    c.restore();
  }
  c.save();
  c.translate(0, -24);
  c.globalAlpha = ease(.22, .3, t);
  c.transform(1, 0, -.12 * (1 - open), .23 + .77 * open, 0, 0);
  box(c, -92, -136, 184, 136, 0, "#bc542c");
  box(c, -88, -135, 176, 132, 0, s.style === "miniature" ? "#829b59" : "#18515b");
  box(c, -75, -192, 21, 66, 0, "#a84930");
  shape(c, "M-107-127L0-204L107-127Z", "#cb6330");
  shape(c, "M-112-131L0-212L112-131L107-124L0-197L-107-124Z", "#642938");
  disc(c, 0, -158, 19, dark);
  disc(c, 0, -158, 15, amber);
  box(c, -2, -176, 4, 35, 0, "#9e552f");
  box(c, -17, -160, 34, 4, 0, "#9e552f");
  box(c, -77, -94, 94, 76, 0, amber);
  box(c, -73, -92, 86, 71, 0, "#512133");
  for (let row = 0; row < 2; row++) {
    const base = -25 - row * 27;
    box(c, -74, base, 88, 4, 0, "#eca449");
    for (let i = 0; i < 9; i++) {
      const height = 12 + noise(s.seed + i + row) * 11;
      box(c, -69 + i * 9, base - height, 8, height, 0, i % 2 ? s.color : cream);
    }
  }
  // Hinge at the right jamb so the glow underneath is slowly uncovered.
  box(c, 26, -94, 51, 91, 0, grade(c, 0, -94, 0, -3, "#ff8f27", cream));
  c.save();
  c.translate(77, -3);
  c.transform(1 - door * .77, -door * .18, 0, 1, 0, 0);
  box(c, -51, -91, 51, 91, 0, "#ab4427");
  box(c, -45, -85, 39, 56, 0, amber);
  disc(c, -43, -19, 3, amber);
  c.restore();
  for (let j = 0; j < 12; j++) {
    box(c, j * 16 - 96, -122, 16, 31, 5, j % 2 ? cream : "#f05734");
  }
  c.globalAlpha = warm;
  glow(c, -33, -55, 71, "#ffad3788");
  glow(c, 51, -62, 62, "#ffae4988");
  glow(c, 0, -158, 51, "#ffd445b5");
  c.globalAlpha = door;
  shape(c, "M26-3H66L116 33H-11Z", grade(c, 0, -3, 0, 33, "#ffffdc", "#ffdf4800"));
  glow(c, 45, -4, 83, "#ffb43e9d");
  glint(c, 45, -5 - 17 * door, 14 * door, cream);
  c.restore();
  // Gilded scraps rise in a widening spiral off the paper.
  for (let i = 0; i < 62; i++) {
    const age = (t - .24 - noise(i + s.seed) * .56) * 1.6;
    if (age <= 0 || age >= 1) continue;
    const x = sin(age * 8 + i * 13) * (45 + age * 153);
    const y = -32 - age * (s.h > s.w ? 656 : 362);
    glint(c, x, y, (6 + 7 * noise(6 * i)) * sin(age * Math.PI), i % 3 ? amber : cream);
  }
}

export function drawBookshop(c: Brush, s: Take): void {
  const { t, w, h } = s;
  const tall = h > w;
  const pull = s.motion ? 1 : ease(.11, .78, t);
  const light = ease(.01, .13, t);
  const zoom = tall ? 2.47 - pull * 1.48 : 1.92 - pull * .72;
  const coffee = /\b(?:caf[eé]|coffee|tea)(?!\w)/.test(s.words);
  const shift = (coffee ? -249 : 260) * zoom * (1 - pull);
  const x = w * (.5 + (s.x - .5) * (tall ? .24 : .86)) + shift;
  const y = h * ((tall ? .777 : .84) - pull * .059);
  c.save();
  box(c, 0, 0, w, h, 0, dark);
  shelves(c, s, zoom, x, y, light);
  c.translate(x, y);
  c.scale(zoom, zoom);
  box(c, -1050, -111, 2100, 900, 0, grade(c, 0, -111, 0, 226, "#482033", "#6e3128", "#34182a", dark));
  glow(c, -143, -40, 439, "#ff8f3877", 106);
  if (s.cat) {
    c.save();
    c.translate(147, -107);
    cat(c, t);
    c.restore();
  }
  cup(c, s);
  candle(c, s, light);
  book(c, s);
  // A spark travels from the wick into the crease before the shop rises.
  if (!coffee) {
    for (let j = 0; j < 15; j++) {
      const u = ease(.095, .3, t - j * .0026);
      if (u === 0 || u === 1) continue;
      const sx = -260 + 260 * u;
      const sy = -249 + 202 * u - 93 * sin(u * Math.PI);
      const pulse = sin(u * Math.PI);
      glow(c, sx, sy, 1 + (25 - j) * pulse, "#ff95377d");
      if (j === 0) glint(c, sx, sy, 24 * pulse, cream);
      else disc(c, sx, sy, (5 - j * .32) * pulse, amber);
    }
  }
  c.restore();
  box(c, 0, 0, w, h, 0, "rgba(1,10,45," + (.47 * (1 - light)) + ")");
  vignette(c, w, h);
}
