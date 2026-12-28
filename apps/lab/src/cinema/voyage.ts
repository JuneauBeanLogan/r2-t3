import { disc, ease, glint, glow, grade, shape } from "./paint.ts";
import type { Brush, Shot } from "./shot.ts";

const { sin, cos, PI } = Math;
const cream = "#fff2c4";
const ink = "#14172e";

// Split the two opaque, full-width washes into simple gradients for CPU rendering.
function bands(c: Brush, w: number, top: number, end: number, colors: string[]) {
  const step = (end - top) / (colors.length - 1);
  for (let i = 1; i < colors.length; i++) {
    const y = Math.round(top + (i - 1) * step), bottom = Math.round(top + i * step);
    c.fillStyle = grade(c, 0, y, 0, bottom, colors[i - 1]!, colors[i]!);
    c.fillRect(0, y, w, bottom - y + 1);
  }
}

// Neighboring strips share an edge so the two curtains can ripple independently.
function curtain(c: Brush, s: Shot, horizon: number, wake: number) {
  const { w, t } = s;
  c.save();
  for (const layer of [1, 0]) {
    const mint = layer ? "#af94ff" : "#68facc";
    const top = horizon * (s.style === "paper" ? .22 : .51);
    const edge = Array.from({ length: 121 }, (_, i) => {
      const u = i / 120;
      return horizon * (.31 + .09 * layer +
        .13 * sin(7 * u - 1.1 * t + 2 * layer) + .1 * cos(14 * u + 2 * t) +
        .027 * sin(47 * u - 6 * t) + .09 * Math.exp(-(((u - .7) * 8) ** 2)));
    });
    const veil = new Path2D();
    edge.forEach((y, i) => veil.lineTo(i * w / 120, y));
    const layers = s.style === "paper" ? 5 : 14;
    c.fillStyle = mint;
    for (let k = 0; k < layers; k++) {
      c.beginPath();
      edge.forEach((y, i) => c.lineTo(i * w / 120, y - top * k / layers));
      for (let i = 120; i >= 0; i--) c.lineTo(i * w / 120, edge[i]! - top * (k + 1) / layers);
      c.globalAlpha = (layer ? .36 : .59 + .25 * wake) * (1 - k / layers) ** 1.4;
      c.fill();
    }
    c.globalAlpha = .11;
    edge.forEach((y, i) => c.fillRect(i * w / 120, y, 2, -top * (.46 + .28 * sin(i * 4 + 3 * t))));
    c.globalAlpha = layer ? .23 : .45;
    c.strokeStyle = "#cbffee";
    c.lineWidth = 2;
    c.stroke(veil);
  }
  c.restore();
}

function sky(c: Brush, s: Shot, horizon: number, sunX: number, wake: number, random: () => number) {
  const { w, t, night, style } = s;
  const natural = style === "natural";
  bands(c, w, 0, horizon, night
    ? ["#080e29", natural ? "#163659" : "#1f255c", "#165d84", "#58bdb6", "#f6c58f"]
    : ["#4489b5", "#93d8df", "#ffecb0", "#ff9676"]);
  if (s.stars) {
    for (let i = 0; i < 157; i++) {
      const x = random() * w - 9 * t, y = random() * horizon * .82;
      const light = 1.15 + .5 * sin(t * 8 + i);
      if (i % 12 === 1) glint(c, x, y, light * 3.2, cream);
      else disc(c, x, y, light * .83, "#ddf9ffaf");
    }
  }
  if (s.aurora) curtain(c, s, horizon, wake);
  const sunY = horizon * .49, r = w < 800 ? 45 : 38;
  glow(c, sunX, sunY, r * 5, "#fff4b763");
  if (night) {
    c.save();
    c.translate(sunX, sunY);
    c.scale(r, r);
    shape(c, "M.35 -.94 A1 1 0 1 0 .93 .38 A.84 .84 0 0 1 .35 -.94", cream);
    c.restore();
  } else disc(c, sunX, sunY, r, cream);
  // Wind combs the last clouds over the peaks.
  for (let i = 0; i < 19; i++) {
    const x = random() * (w + 180) - 80 - (25 + i * 2) * t;
    const y = horizon * (.48 + random() * .32);
    disc(c, x, y, 25 + 125 * random(), night ? "#fff3ca20" : "#fff4cc70", 1 + random() * 4);
  }
}

function coast(c: Brush, s: Shot, horizon: number, random: () => number) {
  const { w, t, night } = s;
  const size = w < 800 ? 118 : 90;
  c.save();
  c.translate(-t * 22, horizon);
  for (let x = -70; x < w + 150; x += 79 + 63 * random()) {
    const h = size * (.3 + random());
    const shade = night ? "#3f7b95" : "#bc7b88";
    shape(c, `M${x - 173} 0 l173 -${h} 180 ${h}Z`, shade);
    shape(c, `M${x} -${h} l-16 ${h * .33} 36 ${h * .32} -5 ${h * .35} h165Z`, night ? "#2e5881" : "#9c647f");
    shape(c, `M${x} -${h} l-55 ${h * .32} 38 -${h * .12} 14 ${h * .06} 5 -${h * .14} 41 ${h * .12} Z`, night ? "#bde4dc" : "#ffe2ba");
  }
  for (const side of [-1, 1]) {
    c.save();
    c.translate((side > 0 ? 0 : w) - 51 * t, 0);
    c.scale(side * Math.min(1, w / 1050), 1);
    const land = side === 1 ? "#143152" : "#1c4063";
    shape(c, "M-130 0 V-123 Q15 -93 122 -51 Q188 -34 255 -17 L325 0Z", land);
    for (let i = 0; i < 54; i++) {
      const x = i * 6 - 34, y = Math.min(-4, x * .28 - 84);
      const h = random() * (57 - x * .14) + 10;
      shape(c, `M${x} ${y - h} l8 ${h * .55} -4 -2 8 ${h * .33} -6 -2 8 ${h * .32} H${x + 6} V0 H${x - 6} V${y} h-9 l9 -${h * .32} -5 1 8 -${h * .33} -5 2Z`, land);
    }
    if (side === 1) {
      shape(c, "M190 -29 L196 -84 H206 L213 -29Z", "#f9ac6f");
      shape(c, "M201 -84 H206 L213 -29 H203Z M190 -78 L201 -91 L212 -78Z", "#843342");
      shape(c, "M176 -21 L186 -33 H214 L232 -19Z", land);
      shape(c, "M194 -77 H208 V-66 H194Z", cream);
      glow(c, 201, -71, 35 + 12 * sin(t * 11), "#ffaf54ac");
    }
    c.restore();
  }
  c.restore();
}

function tabby(c: Brush, s: Shot, reach: number, wave: number) {
  const { t, color } = s;
  const fur = grade(c, 0, -90, 0, -36, "#ffad42", "#bc4324");
  // A loose curl of tail keeps its balance as the little sailor leans out.
  const tail = `M43 -42 C-18 -29 -37 -104 -7 ${-81 + wave}`;
  shape(c, tail, null, "#eb712d", 16);
  shape(c, `M-11 ${-83 + wave} Q-6 ${-87 + wave} -2 ${-76 + wave}`, null, cream, 15);
  shape(c, "M-19 -70 l14 -3 M-10 -51 l10 -9 M6 -40 l6 -13", null, "#a33d24", 5);
  shape(c, `M18 -29 Q8 -75 ${43 + reach * 9} -98 L84 -89 L91 -40 L80 -31Z`, fur);
  shape(c, "M68 -92 Q51 -55 67 -39 H91 L82 -91Z", cream);
  shape(c, "M25 -70 Q41 -64 43 -69 M20 -55 L29 -54", null, "#943c28", 5);
  const flutter = 11 * sin(t * 22);
  shape(c, `M57 -94 C13 -83 21 ${-125 + flutter} -24 ${-110 + flutter} l12 -10 -16 -5 C15 ${-152 + flutter} 27 -99 56 -108Z`, color);
  shape(c, "M36 -98 Q50 -87 81 -90 L79 -80 Q53 -75 32 -88Z", color);
  c.save();
  c.translate(61 + 9 * reach, -121 + wave * .25);
  c.rotate(.15 - .37 * reach + .14 * ease(.59, .76, t) - .3 * ease(.82, .95, t));
  const head = "M-37 -3 L-34 -42 Q-33 -50 -28 -46 L-10 -32 Q5 -36 20 -29 L34 -43 Q40 -48 40 -37 L41 -1 C51 35 -43 47 -37 -3Z";
  shape(c, head, grade(c, 0, -35, 0, 27, "#ffd36e", "#ff922e", "#dc5724"), "#ffda84", 2);
  shape(c, "M-29 -35 L-16 -24 L-31 -13Z M35 -34 L35 -15 L26 -24Z", "#ad3d36");
  shape(c, "M-10 -31 Q-4 -13 -2 -33 M0 -33 Q5 -6 9 -32 M13 -31 Q16 -14 20 -28 M-37 -4 L-21 3 L-37 5 M-34 12 L-21 11 L-30 17", "#ad4224");
  shape(c, "M-17 14 Q-14 5 6 3 Q14 0 18 2 Q38 -2 39 8 C40 31 -21 41 -17 14Z", cream);
  shape(c, "M8 4 q7 -3 12 -1 q-3 8 -6 7Z M14 10 Q14 17 8 15 Q15 21 15 12 Q20 17 23 12 Q19 15 14 10Z", "#582637");
  const blink = Math.min(1, Math.abs(t - .59) * 42);
  for (const x of [-5, 29]) {
    const open = x > 0 ? blink : Math.min(blink, Math.abs(t - .932) * 18);
    if (open < .32) shape(c, `M${x - 7} -5 q7 -7 14 -1`, null, ink, 3);
    else disc(c, x, -6, 7.5, ink, 2 + 8 * open);
    if (open > .4) disc(c, x + 2, -6 - 4 * reach, 2.7, "#fffaf1");
  }
  shape(c, "M-10 8 L-46 5 M-10 13 L-40 18 M33 8 L52 3 M33 12 L54 14", null, cream, 1.6);
  c.restore();
  const x = 90 + 29 * reach, y = -48 - 79 * reach;
  shape(c, `M76 -72 Q96 -54 ${x} ${y}`, null, "#ed7327", 17);
  disc(c, x, y, 10, cream);
  disc(c, 48, -38, 13, cream, 8);
}

function boat(c: Brush, s: Shot, reach: number, wave: number) {
  const { color, t } = s;
  const paper = s.style === "paper";
  const sail = paper ? "#ffdda2" : grade(c, 0, -220, 0, -53, "#fff9cf", "#ffd58b", "#f28a43");
  shape(c, "M-149 -58 L-45 -228 L145 -60", null, "#56353e", 2);
  shape(c, "M-45 -33 V-247 M-151 -64 L-37 -60", null, "#48263a", 7);
  shape(c, "M-43 -233 V-68", null, "#e68046", 2);
  shape(c, `M-45 -249 C-75 -267 -80 ${-235 + wave} -119 ${-250 + wave} l18 15 -21 6 C-80 ${-212 + wave} -76 -243 -45 -228Z`, color);
  disc(c, -45, -249, 5, cream);
  shape(c, "M-51 -217 C-85 -192 -151 -118 -145 -65 Q-113 -81 -51 -64 Q-64 -130 -51 -217Z", sail, cream, 1.8);
  shape(c, "M-53 -210 Q-119 -101 -54 -65 Q-111 -81 -144 -66 Q-134 -149 -53 -210Z", "#d06b3635");
  shape(c, "M-80 -192 Q-108 -151 -117 -115 M-141 -95 Q-94 -112 -55 -91", null, "#fff3b678", 2);
  if (s.cat) tabby(c, s, reach, wave);
  else shape(c, "M-38 -209 Q94 -132 127 -64 Q65 -85 -38 -62 Q-19 -137 -38 -209Z", sail, cream, 2);
  const hull = "M-166 -61 Q-17 -24 157 -66 Q139 -18 94 2 H-112 Q-144 -14 -166 -61Z";
  shape(c, hull, grade(c, 0, -67, 0, 3, "#932e32", "#c44934", "#432239"), "#48243a", 3);
  shape(c, "M-158 -48 Q-22 -12 150 -55", null, color, 9);
  shape(c, "M-166 -61 Q-17 -24 157 -66", null, cream, 4);
  shape(c, "M-144 -31 Q-11 3 132 -34", null, "#f6a865", 2.4);
  for (const x of [-98, -67, 75, 106]) {
    const y = -17 - x * x * .00096;
    disc(c, x, y, 7, "#ffc164");
    disc(c, x, y, 5.4, "#281d32");
  }
  shape(c, "M-163 -48 V-92 M-175 -89 H-151 L-157 -96 H-169Z M-171 -69 H-155 V-65 H-171Z", ink, ink, 2);
  glow(c, -163, -78, 66 + wave, "#ff9425c9");
  shape(c, "M-171 -87 H-155 L-157 -69 H-169Z", cream);
}

function water(c: Brush, s: Shot, horizon: number, sunX: number, random: () => number) {
  const { w, h, t, night } = s;
  const deep = h - horizon;
  bands(c, w, horizon, h, night
    ? ["#519798", "#1e616e", "#123c5a", "#081629"]
    : ["#ffcf88", "#559eae", "#34718e", "#224569"]);
  // Short reflections of the forest break up where the wind catches the water.
  for (const side of [-1, 1]) {
    c.save();
    c.translate((side > 0 ? 0 : w) - 73 * t, horizon);
    c.scale(side * Math.min(1, w / 1050), 1);
    shape(c, "M-150 0 H313 L228 8 L254 10 L141 17 L164 21 L-150 43Z", "#10244a83");
    shape(c, "M-150 53 L140 24 L109 35 L155 34 L-150 73Z", "#10244a47");
    for (let i = 0; i < 25; i++) {
      const x = 201 + sin(i * 67 + t * 9) * (i + 3);
      disc(c, x, i * 2.2, 3 + i * .31, side > 0 ? "#ffb86180" : "#192d527d", .95);
    }
    c.restore();
  }
  for (let i = 0; i < 235; i++) {
    const z = random(), u = random();
    const y = horizon + deep * z * z;
    const across = (w + 180) * u - 200 * t * (z + .12);
    const x = (across + w + 180) % (w + 180) - 90;
    const len = (2 + 49 * z) * (.65 + .3 * sin(t * 12 + i));
    disc(c, x, y, len, i % 3 === 0 ? "#c9fff23e" : "#081c382e", .65 + z * 1.7);
    if (i % 2 === 0) {
      const mirror = sunX + (u - .5) * (58 + 117 * z) + 16 * sin(i + 7 * t);
      disc(c, mirror, y, len, i % 4 === 0 ? "#ffe69b92" : "#fffbd958", .8 + z);
    } else if (s.aurora) disc(c, w * (.72 + .18 * u) + sin(5 * t + i) * 43, y, len, "#72ffdd59", 1.7);
  }
}

function wake(c: Brush, t: number, random: () => number) {
  for (let i = 0; i < 61; i++) {
    const z = random(), x = (random() - .5) * (259 - z * 70);
    const width = (4 + random() * 26) * (.73 + .27 * sin(13 * t + i));
    disc(c, x + 7 * sin(14 * t + i), z * 99, width * 1.3, z < .3 ? "#d3483859" : x < -37 ? "#ffc6693d" : "#ff81483b", 1 + 2 * random());
  }
  shape(c, "M-100 0 Q-155 -4 -167 -9 Q-152 -3 -151 1 Q-189 3 -206 -1 Q-187 14 15 5 Q-65 2 -72 -4Z", "#affff49f");
  shape(c, "M-45 4 Q49 7 96 -10 Q105 -16 118 -11 Q139 -24 155 -13 Q135 -13 131 -5 Q156 1 171 -5 Q149 13 -45 4Z", "#bffff6ca");
  for (let i = 0; i < 48; i++) {
    const age = (random() + 3.5 * t) % 1;
    const x = i % 3 === 0 ? 117 + 29 * age : -97 - 244 * age;
    const y = 3 + age * 23 - (i % 3 === 0 ? 29 : 10) * sin(age * PI) - random() * 10;
    disc(c, x, y, (i % 3 === 0 ? 3 : 11) * (1 - age), "#d6fffbcc", 2 * (1 - age));
  }
}

// The spark meets the paw in boat coordinates, then skips off the water.
function spark(c: Brush, s: Shot, x: number, y: number, size: number, angle: number, random: () => number) {
  const { t, w, h, cat } = s;
  const dive = ease(.12, .54, t), skip = ease(.55, .81, t), rings = ease(.8, 1, t);
  const px = cat ? 127 : 91, py = cat ? -137 : -110;
  const endX = x + size * (px * cos(angle) - py * sin(angle));
  const endY = y + size * (py * cos(angle) + px * sin(angle));
  const impactX = x + size * (176 - rings * 90), impactY = y + 9;
  const starX = endX + (.89 * w - endX) * (1 - dive) - w * .14 * sin(PI * dive)
    + (impactX - endX) * skip + size * 34 * sin(PI * skip);
  const starY = endY + (.095 * h - endY) * (1 - dive) + (impactY - endY) * skip - size * 47 * sin(PI * skip);
  if (t < .82) {
    const flash = 1 - Math.abs(t - .55) * 11;
    const r = (10 + 7 * dive + 15 * Math.max(0, flash)) * size;
    glow(c, starX, starY, r * 3.4, "#ffb329a0");
    glow(c, starX, starY, r * 1.5, "#ffe991fa");
    if (s.stars) glint(c, starX, starY, r, cream);
    else {
      const wings = 8 + 5 * sin(t * 62);
      disc(c, starX - wings * .5, starY, wings * .55, cream, 4);
      disc(c, starX + wings * .5, starY, wings * .55, cream, 4);
    }
  }
  if (t > .8) {
    c.save();
    c.translate(impactX, impactY);
    c.scale(1, .19);
    c.globalAlpha = 1 - rings;
    glow(c, 0, 0, 134, "#ffb936df");
    for (let i = 1; i <= 3; i++) {
      const r = 5 + 49 * i * rings;
      c.beginPath();
      c.arc(0, 0, r, 0, 2 * PI);
      c.strokeStyle = cream;
      c.lineWidth = 5;
      c.stroke();
    }
    c.restore();
  }
  for (const start of [.54, .8]) {
    const age = (t - start) / .2;
    if (age < 0 || age >= 1) continue;
    for (let i = 0; i < 24; i++) {
      const a = random() * 2 * PI, r = (12 + 87 * age) * (.4 + random()) * size;
      const dx = r * cos(a), dy = r * (start > .6 ? -Math.abs(sin(a)) : sin(a));
      disc(c, (start > .6 ? impactX : endX) + dx, (start > .6 ? impactY : endY) + dy + age * age * 47, 2.6 * (1 - age), cream, 3.2 * (1 - age));
    }
  }
}

export function drawVoyage(c: Brush, s: Shot): void {
  const { w, h, t } = s;
  let state = s.seed;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const portrait = w < h;
  const focus = s.motion ? .5 : ease(.03, .62, t) - .36 * ease(.75, 1, t);
  const reach = ease(.29, .54, t) - ease(.6, .79, t);
  const size = (portrait ? 1.01 : .88) + focus * .46 + (s.style === "miniature" ? .09 : 0);
  const low = s.angle === "Water level" || s.angle === "Low angle";
  const high = s.angle === "High angle" || s.angle === "Aerial" || s.angle === "Overhead";
  const level = (s.y === "high" ? -.105 : s.y === "low" ? .025 : 0);
  const horizon = Math.round(h * ((portrait ? .584 : .563) + (low ? .052 : high ? -.135 : 0) + level));
  const x = Math.min(w - size * 209, Math.max(size * 186, (s.x - .092 + t * .135) * w));
  const y = h * ((portrait ? .72 : .77) + level) + 4.5 * sin(13 * t);
  const angle = .036 * sin(11 * t + .37);
  const sunX = w * ((s.x < .4 ? .74 : .207) - (s.motion === "Locked" ? 0 : .022 * t));
  c.save();
  c.lineJoin = c.lineCap = "round";
  sky(c, s, horizon, sunX, reach, random);
  coast(c, s, horizon, random);
  water(c, s, horizon, sunX, random);
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  disc(c, 0, 4, 171, "#08163480", 12);
  c.save();
  c.rotate(angle);
  boat(c, s, reach, 5 * sin(19 * t));
  c.restore();
  wake(c, t, random);
  c.restore();
  spark(c, s, x, y, size, angle, random);
  c.restore();
}
