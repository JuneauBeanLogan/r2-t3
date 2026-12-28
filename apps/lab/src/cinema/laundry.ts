import { arc, box, cat, disc, ease, glint, glow, grade, noise, shape, tau, vignette } from "./paint.ts";
import type { Brush, Shot } from "./shot.ts";

const { sin, cos } = Math;
const ink = "#08182e";
const gold = "#ffc96f";
const white = "#fffbda";
const pitch = 432;
const axle = -198;

// The high windows and suspended brass shades slide past the dryer bank at different rates.
function windows(c: Brush, s: Shot, scale: number, x: number, horizon: number) {
  const { night, w, h, t, seed } = s;
  const top = horizon - 462 * scale;
  const warm = s.style === "paper" || s.style === "miniature";
  box(c, 0, 0, w, h, 0, ink);
  if (top < -22) return;
  c.save();
  c.translate(x, top);
  c.scale(scale, scale);
  box(c, -1500, -530, 3000, 530, 0, grade(c, 0, -305, 0, 5, ...(night
    ? ["#081634", warm ? "#903c58" : "#1d3c6d", "#448db2"]
    : ["#429dc7", "#ffce9a", "#ef7763"])));
  if (s.aurora) {
    for (let j = 0; j < 4; j++) {
      c.beginPath();
      c.moveTo(-500, -115);
      c.bezierCurveTo(-90, -340 + 33 * sin(t * 6 + j), 20, 5, 350, -290);
      c.strokeStyle = "#8bfdea44";
      c.lineWidth = 8 + j * 4;
      c.stroke();
    }
  }
  for (let i = 0; i < 90; i++) {
    const a = noise(i + seed);
    disc(c, a * 1700 - 850, -90 - 280 * noise(i - 21), 1 + a, "#d9f9ff85");
  }
  const moon = s.x < .5 ? 98 : -98;
  const altitude = h > w ? -178 : -134;
  glow(c, moon, altitude, 99, "#ffdf864a");
  disc(c, moon, altitude, 26, night ? "#fff4cb" : "#fff7dc");
  for (let i = -22; i < 22; i++) {
    const a = noise(seed + i * 53);
    const y = -20 - a * 89;
    const left = i * 41;
    box(c, left, y, 42, 130, 0, a > .5 ? "#183255" : "#102745");
    for (let j = 0; j < 4; j++) {
      box(c, left + (j % 2) * 13 + 7, y + 7 + 10 * Math.floor(j / 2), 6, 4, 0, noise(53 * i + j) > .55 ? gold : "#407389");
    }
  }
  for (let i = -3; i <= 3; i++) {
    const ix = (i + .5) * 346 + (w * s.x - x) * .35;
    box(c, ix, -460, 15, 450, 2, ink);
    box(c, ix + 15, -460, 3, 450, 0, "#ffc99084");
  }
  box(c, -1400, -33, 2800, 38, 0, ink);
  box(c, -1400, -32, 2800, 5, 0, "#7e9baa");
  for (const at of [-pitch, 0, pitch]) {
    c.save();
    c.translate(at, -Math.max(92, 114 / scale));
    box(c, -3, -460, 6, 426, 0, ink);
    glow(c, 0, 32, 148, "#ff905640");
    box(c, -15, -48, 30, 26, 6, "#bb7953");
    shape(c, "M-56 3Q-45-28 -15-34L15-34Q45-26 56 3Z", grade(c, -53, 0, 53, 0, "#314567", "#1d2345", "#916354"));
    disc(c, 0, 2, 56, gold, 8);
    disc(c, 0, 3, 41, white, 6);
    c.restore();
  }
  c.restore();
}


// A bank of enamel front loaders. All dimensions are in the machine's local plane.
function casing(c: Brush, s: Shot, hero: boolean) {
  const chrome = grade(c, -180, -390, 200, -461, "#6596a5", "#fbf4d7", "#83a3bd", "#e1eef3", "#648294");
  const enamel = !hero ? "#42748b"
    : s.style === "paper" ? "#ed9c66"
    : s.style === "miniature" ? grade(c, 0, -457, 0, -8, "#ffe4bd", "#ef8168", "#904867")
    : s.style === "natural" ? grade(c, 0, -457, 0, -8, "#edf2ee", "#b3ada4", "#5a757d")
    : grade(c, -83, -457, 15, -8, "#fff2c4", "#bdcec9", "#739faa", "#244e67");
  box(c, -204, -33, 408, 33, 7, "#081127");
  box(c, -216, -462, 432, 449, 21, "#0a2036");
  box(c, -213, -461, 426, 444, 20, enamel);
  box(c, -209, -459, 418, 86, 16, grade(c, 0, -460, 0, -373, "#e1f3ee", "#80b3bf", "#245278"));
  box(c, -204, -453, 408, 74, 12, hero ? "#276577" : "#113853");
  box(c, -199, -449, 398, 63, 10, grade(c, -125, -448, -123, -382, "#6696a0", "#235877", "#19374f"));
  box(c, -207, -376, 414, 4, 2, chrome);
  box(c, -188, -443, 81, 54, 6, chrome);
  box(c, -182, -430, 69, 35, 4, "#1e3853");
  box(c, -180, -427, 65, 11, 3, "#698494");
  box(c, -180, -428, 65, 3, 1, "#fff6dc");
  for (let j = 0; j < 7; j++) {
    box(c, -92 + j * 7, -426, 3, 19, 1, "#102a40");
  }
  for (const x of [-181, 181]) {
    for (let j = 0; j < 4; j++) {
      box(c, x - 18, -71 + j * 8, 36, 4, 2, "#0c2943");
      box(c, x - 18, -67 + j * 8, 36, 1, 0, "#7aacc4");
    }
    disc(c, x, -349, 4, chrome);
  }
  c.save();
  c.translate(0, -416);
  for (let i = -5; i <= 5; i++) {
    c.save();
    c.rotate(i * .36);
    box(c, -1, -31, 2, i % 3 === 0 ? 6 : 3, 1, white);
    c.restore();
  }
  disc(c, 0, 3, 23, ink);
  disc(c, 0, 0, 22, grade(c, -17, -17, 14, 19, white, "#99bfcf", "#44728b"));
  c.rotate(1.12 - 2.29 * ease(.26, .58, s.t));
  box(c, -5, -20, 11, 40, 4, "#204365");
  box(c, -3, -20, 6, 9, 2, "#ff9257");
  c.restore();
  for (let i = 0; i < 3; i++) {
    const x = 75 + i * 21;
    disc(c, x, -416, 8, ink);
    disc(c, x, -416, 5, i / 3 < s.t ? gold : "#92b7bb");
  }
  disc(c, 163, -415, 21, ink);
  disc(c, 163, -417, 17, "#852f42");
  disc(c, 163, -421, 15, hero ? "#ff6749" : "#3780a3");
  disc(c, 161, -429, 7, "#fff7dc99", 2);
}

// Several layers of tumbling fabric slow to a stop just before the latch clicks.
function drum(c: Brush, s: Shot, index: number) {
  const { t, seed, color, stars } = s;
  const spin = index ? 11 * t + index * 8 : 7 * (1 - (1 - Math.min(1, t / .62)) ** 2);
  c.save();
  c.beginPath();
  c.arc(0, 0, 136, 0, tau);
  c.clip();
  disc(c, 0, 0, 137, "#050e28");
  if (!index) glow(c, -43 * sin(spin), 38 * cos(spin), 158, "#2964ad");
  c.rotate(spin);
  const folds = new Path2D("M-109-52C-85-102-16-128 42-114C17-93 70-91 97-55C26-95-3-31-54-45C-91-51-72-87-109-52Z");
  for (let j = 0; j < (index ? 4 : 6); j++) {
    c.save();
    c.rotate(j * 2.26 + .22 * sin(j + t * 16));
    c.translate(0, 16 * sin(t * 23 - j));
    c.fillStyle = grade(c, -15, -116, 10, -35, j % 3 === 0 ? color : j % 2 ? "#489eb7" : "#ef946c",
      j % 2 ? "#204385" : "#572b62", "#112046");
    c.fill(folds);
    shape(c, "M-93-74Q-64-113 24-115Q-27-99-58-66Z", "#ffeac92b");
    c.restore();
  }
  if (!index) glow(c, 0, 0, 114, "#060f36");
  if (stars) {
    for (let j = 0; j < (index ? 26 : 92); j++) {
      const d = noise(j + 37 + seed);
      const theta = tau * noise(j * 2 + seed) + 2 * d * sin(t * 9) + index;
      const radius = 24 + d * 107;
      const x = cos(theta) * radius;
      const y = sin(theta) * radius;
      const pulse = .63 + .34 * cos(j + 26 * t);
      if (j % 7 === 0) {
        if (!index) glow(c, x, y, 33 * pulse, "#ff9940a6");
        glint(c, x, y, 13 * pulse + 3, white);
      } else disc(c, x, y, 2.4 * pulse, j % 2 ? gold : white);
    }
  }
  c.restore();
}

function machine(c: Brush, s: Shot, index: number) {
  c.save();
  c.translate(index * pitch, 0);
  casing(c, s, !index);
  c.translate(0, axle);
  const chrome = grade(c, -122, -115, 122, 138, "#356487", "#ffecc8", "#365977", "#abc7c6", "#1e445d");
  disc(c, 0, 8, 169, "#152a4057");
  disc(c, 0, 0, 170, "#265268");
  disc(c, 0, -1, 168, chrome);
  disc(c, 0, 0, 159, "#081a32");
  disc(c, 0, 0, 149, grade(c, 0, -143, 0, 149, "#245675", "#0b1634", "#a9d7e3"));
  drum(c, s, index);
  arc(c, 136, 0, tau, 2, "#0a1736");
  arc(c, 163, 3.48, 4.83, 3, "#fff5ce");
  arc(c, 153, .49, 2.45, 3, "#88abb7");
  shape(c, "M-122 5Q-106-129 24-121Q-40-85-23 3Q-63-10-122 5Z", grade(c, -80, -128, -45, 36, "#beeff974", "#98edf503"));
  arc(c, 118, 3.58, 4.04, 4, "#fffaf194");
  arc(c, 129, .23, 1.22, 5, "#dcfff836");
  box(c, 149, -42, 26, 84, 12, ink);
  box(c, 151, -40, 22, 78, 12, grade(c, 161, -40, 161, 38, white, "#7698aa", "#244361"));
  if (index) box(c, -216, -264, 432, 462, 0, "#01143672");
  c.restore();
}

function floor(c: Brush, s: Shot, horizon: number) {
  const { w, h } = s;
  // Sample the completed set once, including rotating drums and any parallax.
  const rows = Math.round(c.canvas.height * horizon / h);
  const height = h - horizon;
  c.save();
  c.translate(0, horizon);
  c.scale(1, -Math.max(.78, height / horizon));
  c.drawImage(c.canvas, 0, 0, c.canvas.width, rows, 0, -horizon, w, horizon);
  c.restore();
  box(c, 0, horizon, w, height, 0, grade(c, 0, horizon, 0, h, "#052943ad", "#021639a4", "#051633f1"));
  c.beginPath();
  for (let i = -5; i <= 5; i++) {
    c.moveTo(w / 2 + i * 188, horizon);
    c.lineTo(w / 2 + i * (188 + height * .62), h);
  }
  for (let y = 20; y < height; y = y * 1.57 + 24) {
    c.moveTo(0, horizon + y);
    c.lineTo(w, horizon + y);
  }
  c.lineWidth = 2;
  c.strokeStyle = "#78d8fb27";
  c.stroke();
}

// Orbit, burst through the glass, skim the wet tiles, float back up.
function pose(s: Shot, t: number, floorDepth: number) {
  const side = s.x < .5 ? 1 : -1;
  const angle = 13.2 * t - 2.8;
  const orbit = 83 * (1 - ease(.24, .54, t));
  const escape = ease(.53, .85, t);
  const rise = ease(.85, 1, t);
  const r = 23 + 15 * ease(.4, .57, t) + 45 * escape + 19 * rise;
  const sweep = s.h > s.w ? 54 : 94;
  const x = orbit * cos(angle) + side * (sweep * sin(escape * tau) + 23 * rise);
  const y = axle + orbit * sin(angle) + (floorDepth - axle) * escape - 99 * rise;
  return { x, y, r, turn: t * 5 + 2 * escape - .9 * rise };
}

function subject(c: Brush, s: Shot, p: ReturnType<typeof pose>) {
  const { x, y, r, turn } = p;
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(r * (.86 + .14 * cos(turn * 3)), r);
  if (s.stars) {
    // Alternating folded facets catch the light as the five tips turn.
    for (let i = 0; i < 10; i++) {
      const a = i * tau / 10;
      const b = a + tau / 10;
      const u = i % 2 ? .51 : 1;
      const v = i % 2 ? 1 : .51;
      c.beginPath();
      c.moveTo(.03, -.07);
      c.lineTo(sin(a) * u, -cos(a) * u);
      c.lineTo(sin(b) * v, -cos(b) * v);
      c.closePath();
      const light = .5 + .5 * sin(a + turn + 1 + (i % 2 ? 1.4 : 0));
      c.fillStyle = "rgb(255," + (124 + 131 * light) + "," + (48 + 167 * light) + ")";
      c.fill();
      c.lineWidth = .016;
      c.strokeStyle = "#ffe193";
      c.stroke();
    }
    glint(c, 0, -.8, .32, "#ffffff");
  } else {
    shape(c, "M-.31-1H.4V.38C.4.67.17.84-.1.84H-.86A.35.35 0 0 1-.86.14H-.31Z", white);
    box(c, -.31, -.89, .71, .16, 0, s.color);
    box(c, -.31, -.63, .71, .065, 0, s.color);
    disc(c, -.89, .49, .35, s.color);
  }
  c.restore();
}

function flight(c: Brush, s: Shot, depth: number) {
  const { t } = s;
  const skim = depth * .73 - 76;
  const p = pose(s, t, skim);
  const burst = Math.exp(-(((t - .57) / .052) ** 2));
  const approach = ease(.62, .86, t);
  const contact = skim + 76;
  const { x, y, r } = p;
  if (burst > .006) {
    c.save();
    c.translate(0, axle);
    c.globalAlpha = burst;
    glow(c, 0, 0, 238, "#ff9647cc");
    arc(c, 138 * ease(.46, .68, t), 0, tau, 2, "#fff8ab80");
    c.restore();
  }
  if (approach) {
    c.save();
    c.globalAlpha = approach * .55;
    glow(c, x, contact, r * 2.4, "#ffaf42", 48);
    c.globalAlpha *= 1 - ease(.87, .99, t);
    c.scale(1, .6);
    c.translate(0, contact / .6 + contact);
    c.scale(1, -1);
    subject(c, s, p);
    c.restore();
    for (let j = 0; j < 3; j++) {
      const wave = (t - .835 - j * .035) * 5;
      if (wave < 0) continue;
      c.save();
      c.translate(0, contact);
      c.scale(1, .18);
      c.globalAlpha = (1 - wave) * .8;
      arc(c, 221 * wave, 0, tau, 3, gold);
      c.restore();
    }
  }
  c.save();
  c.globalCompositeOperation = "lighter";
  for (let i = 1; i <= 79; i++) {
    const age = i / 80;
    if (age * .18 > t + .025) break;
    const a = noise(i + s.seed) * tau;
    const tail = pose(s, Math.max(0, t - age * .18), skim);
    const radius = (tail.r + 28) * age;
    const tx = tail.x + radius * sin(a);
    const ty = tail.y + radius * cos(a) + age * age * 25;
    c.globalAlpha = 1 - age;
    if (i % 6) disc(c, tx, ty, 2 + 2 * sin(a), gold);
    else glint(c, tx, ty, 12 * (1 - age) + 4, white);
  }
  c.globalAlpha = .61;
  glow(c, x, y, r * 2.13, "#fb732e");
  glow(c, x, y, r * 3.4, "#eb5b111a");
  glow(c, x, y, r * (3 + burst * 7), "#ffbc59", r * .09);
  c.restore();
  subject(c, s, p);
}

export function drawLaundry(c: Brush, s: Shot): void {
  const { w, h, t } = s;
  const portrait = h > w;
  // Explicit camera moves, including a locked shot, are applied in draw.ts.
  const directed = "motion" in s && !!s.motion;
  const dim = ease(.61, .9, t);
  const push = directed ? 0 : ease(0, .63, t);
  const tilt = directed ? .48 : dim;
  const zoom = (portrait ? 1.22 : .885) * (1 + push * .225 + tilt * .03);
  const horizon = Math.round(h * ((portrait ? .68 : .775) - .026 * push - .235 * tilt));
  const x = w * s.x + (directed ? 0 : (portrait ? 19 : 57) * (1 - push));
  c.save();
  c.lineJoin = "round";
  windows(c, s, zoom, x, horizon);
  c.save();
  c.translate(x, horizon);
  c.scale(zoom, zoom);
  for (let j = -2; j <= 2; j++) {
    if (x + (j + .5) * pitch * zoom < 0 || x + (j - .5) * pitch * zoom > w) continue;
    machine(c, s, j);
  }
  if (s.cat) {
    c.scale(s.x < .5 ? -1 : 1, 1);
    c.translate(75, -464);
    cat(c, t);
  }
  c.restore();
  floor(c, s, horizon);
  if (dim > 0) box(c, 0, 0, w, h, 0, "rgba(4,10,37," + dim * .47 + ")");
  c.save();
  c.translate(x, horizon);
  c.scale(zoom, zoom);
  flight(c, s, (h - horizon) / zoom);
  c.restore();
  vignette(c, w, h);
  c.restore();
}
