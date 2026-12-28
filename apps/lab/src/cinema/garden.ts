import type { Brush, Shot } from "./shot.ts";
import type { Story } from "./story.ts";
import { disc, ease, glint, glow, grade, noise, shape } from "./paint.ts";

type Scene = Shot & Story;
const { sin, cos, PI } = Math;
const pearl = "#fff8da";
const midnight = "#111531";

// A little clearing, seen through the lower branches of two old trees.
function clearing(c: Brush, s: Scene, ground: number) {
  const { w, h, t, night, seed } = s;
  const sky: [string, string, string] = night ? ["#161535", "#343270", "#ad6986"]
    : s.style === "natural" ? ["#369bc4", "#8cdddd", "#ffe7ac"]
    : ["#745baf", "#ff9a99", "#ffcb84"];
  // A pair of simple gradients is cheaper to rasterize on the software encoder.
  const band = Math.round(ground / 3);
  c.fillStyle = grade(c, 0, 0, 0, band, sky[0], sky[1]);
  c.fillRect(0, 0, w, band + 1);
  c.fillStyle = grade(c, 0, band, 0, 2 * band, sky[1], sky[2]);
  c.fillRect(0, band, w, band * 1.5);
  const sun = w * (s.x > .58 ? .34 : .655) - 14 * t;
  const y = h * .29, r = w < h ? 61 : 48;
  glow(c, sun, y, 272, night ? "#ffe5c14f" : "#ffeaa8dd");
  disc(c, sun, y, r, pearl);
  if (s.stars) for (let i = 0; i < 86; i++) {
    glint(c, noise(i + seed) * w, noise(i + 21) * ground * .57, 2.8 + 1.8 * sin(t * 9 + i), pearl);
  }
  if (s.aurora) for (let i = 0; i < 8; i++) {
    const v = h * (.12 + .022 * i);
    shape(c, `M-10 ${v} C${w * .4} ${v + sin(t * 4) * 135} ${w * .6} ${v - 110} ${w + 8} ${v + 45}`, null, "#68ffe12d", 22 - i);
  }
  for (let i = 0; i < 10; i++) {
    disc(c, noise(i * 9 + seed) * w - 38 * t, h * (.16 + .26 * noise(i + 5)), 54 + noise(i) * 111, "#ffe6bb36", 2 + i % 4);
  }
  for (let i = 0; i < 3; i++) {
    const base = ground * (.63 + i * .099);
    const shade = night ? ["#635278", "#463f67", "#283555"] : ["#e59287", "#bc777f", "#805479"];
    c.beginPath();
    c.moveTo(-5, ground);
    for (let j = -1; j <= 68; j++) {
      const x = j / 67;
      c.lineTo(x * w, base + 34 * sin(8 * x + 1.9 * i + t * .17) + 24 * cos(17 * x - i) + 6 * noise(j + i));
    }
    c.lineTo(w, ground);
    c.fillStyle = shade[i]!;
    c.fill();
  }
  for (let i = 0; i < 26; i++) {
    const x = w * noise(seed + i * 7) - t * 32;
    const height = (1 - sin(PI * x / w)) * 130 + noise(i) * 88 + 30;
    disc(c, x, ground * .84, height * .16, night ? "#1b314f" : "#5d4464", height);
  }
  const lawn: [string, string, string] = night ? ["#233854", "#196061", "#101635"]
    : ["#415761", "#588454", "#132435"];
  const ridge = Math.round((ground * .72 + h) / 2);
  c.fillStyle = grade(c, 0, ground * .72, 0, ridge, lawn[0], lawn[1]);
  c.beginPath();
  c.moveTo(0, ridge + 1);
  for (let i = 0; i <= 115; i++) {
    const x = i / 115;
    c.lineTo(x * w, ground * (.71 + .067 * sin(PI * x)) + 13 * cos(15 * x) + 8 * noise(i));
  }
  c.lineTo(w, ridge + 1);
  c.fill();
  c.fillStyle = grade(c, 0, ridge, 0, h, lawn[1], lawn[2]);
  c.fillRect(0, ridge, w, h - ridge);
  glow(c, w * .5, ground, w * .53, night ? "#9bffb843" : "#ffe58c9f", h * .143);
  for (let i = 0; i < 8; i++) {
    const x = sun + (i - 4) * 76;
    shape(c, `M${x} 0 l34 0 -285 ${ground} -107 0Z`, night ? "#6bd0f509" : "#ffdc8511");
  }
  for (let i = 0; i < 90; i++) {
    disc(c, noise(seed - i) * (w + 72) - t * 72, ground * (.8 + noise(i * 3) * .54), 28 * noise(i),
      i % 2 ? "#f5e77438" : "#12345742", 1 + i % 3);
  }
}

function arbor(c: Brush, s: Scene, side: number) {
  const { t, w, h, night } = s;
  c.save();
  c.translate(side > 0 ? -17 * t : w - 17 * t, 0);
  c.scale(side * w / 1280, h / 720);
  const bark = night ? "#131735" : "#352340";
  shape(c, "M-100 -20 H540 C424 87 290 46 195 192 Q130 337 173 463 Q177 513 266 543 Q174 522 69 590 L-90 630Z", bark);
  shape(c, "M22 224 Q120 130 256 84 Q73 219 120 474 Q45 343 91 231Z", "#ffffff0d");
  shape(c, "M179 116 Q304 18 576 0 Q394 47 308 122 Q283 122 179 201Z", bark);
  for (let i = 0; i < 30; i++) {
    const x = 5 + i * 18, y = 115 - x * .24;
    const size = 45 + noise(i + side) * 63;
    const green = night ? (i % 2 ? "#1b3345" : "#13263c") : (i % 2 ? "#294652" : "#25384b");
    disc(c, x, y + sin(i + 3 * t) * 3, size, green, .69 * size);
  }
  for (let i = 0; i < 14; i++) {
    const x = 137 + 27 * i, y = 168 - x * .24, d = noise(i + 9 * side) * 95 + 21;
    const sway = 11 * sin(t * 5 + i);
    shape(c, `M${x} ${y} q-12 ${d * .51} ${sway} ${d}`, null, "#203e4b", 2);
    for (let j = 0; j < 8; j++) {
      const k = j / 8, flutter = sin(i + 5 * t);
      const px = x + k * k * sway - 24 * k * (1 - k) + (j % 2 ? -5 : 5) + 3 * flutter;
      disc(c, px, y + d * k, 6 - k * 3, i % 4 ? "#315561" : "#b575a2", 10 - k * 5);
    }
    if (i % 4 === 0) disc(c, x + sway, y + d, 4, "#ffb7a6", 6);
  }
  c.restore();
}

function flower(c: Brush, s: Scene, height: number, size: number, bloom: number, hue: string) {
  const lean = height * .09 * sin(s.t * 8 + size);
  const top = -height * (.73 + .27 * bloom);
  shape(c, `M0 7 Q-7 ${top * .52} ${lean} ${top}`, null, "#3f8056", size * .12);
  c.save();
  c.translate(-2, top * .44);
  c.scale(size * .036, size * .036);
  shape(c, "M0 0 Q-31 1 -40 -34 Q-9 -29 0 0Z M2 7 Q29 2 32 -23 Q4 -10 2 7Z", "#5fba72");
  shape(c, "M0 0 L-32 -29 M2 7 L28 -18", null, "#dfff848a", 1.7);
  c.restore();
  c.save();
  c.translate(lean, top);
  c.rotate(lean * .009);
  const radius = size * (.27 + .73 * bloom);
  c.scale(radius * (.35 + .65 * bloom), radius);
  const sunflower = /sunflowers?/.test(s.words);
  if (/tulips?/.test(s.words)) {
    shape(c, "M-1 -.92 L-.51 -.5 L0 -1 L.41 -.47 L.93 -.94 C1.12 1.15 -1.04 1.22 -1 -.92Z", hue);
    shape(c, "M-.95 -.87 Q-.61 .12 .53 .32 Q-.92 .87 -.95 -.87Z", "#fff4c654");
  } else {
    const count = sunflower ? 14 : /roses?/.test(s.words) ? 9 : 6;
    for (const inner of [false, true]) {
      const rx = inner ? .16 : sunflower ? .2 : .39;
      const y = inner ? -.44 : -.53;
      c.beginPath();
      for (let i = 0; i < count; i++) {
        c.rotate(PI * 2 / count);
        c.moveTo(rx, y);
        c.ellipse(0, y, rx, inner ? .34 : .54, 0, 0, 2 * PI);
      }
      c.fillStyle = inner ? "#ffec9b36" : hue;
      c.fill();
    }
    disc(c, 0, 0, sunflower ? .52 : .33, sunflower ? "#783b36" : "#ffb535");
    disc(c, -.06, -.07, .16, sunflower ? "#9d5441" : pearl);
  }
  c.restore();
}

function flowerbeds(c: Brush, s: Scene, base: number, front: boolean) {
  const { t, w, h, seed } = s;
  const colors = /sunflowers?/.test(s.words) ? ["#ffbd27", "#ffdf4e"] : [s.color, "#f76877", "#f69cb2", "#ffc44e", "#fff6d2"];
  const count = front ? 21 : 33;
  for (let i = 0; i < count; i++) {
    const u = (i + noise(seed + i)) / count;
    const x = u * (w + 136) - t * (front ? 104 : 42) - 18;
    const edge = Math.min(1, (x / w - .5) ** 2 * 4);
    const size = (front ? 19 : 10) + (front ? 28 : 14) * noise(i * 93);
    const height = (front ? 64 : 25) + size * (2.2 + 2.7 * edge) + (front && h > w ? 84 : 0);
    const y = front ? h + 42 - 47 * edge : base * (.89 + .08 * noise(i));
    const bloom = ease(0, .16, t - .53 * u - .14 * noise(i * 17) + (front ? 0 : .07));
    c.save();
    c.translate(x, y);
    if (front) {
      c.fillStyle = i % 2 ? "#123e41" : "#16454a";
      c.beginPath();
      c.ellipse(13, -height * .28, size * .79, height * .7, .48 * sin(i + 3 * t), 0, 2 * PI);
      c.fill();
    } else disc(c, 0, 5, size * 1.3, "#193a4f3d", 2.5);
    flower(c, s, height, size, bloom, colors[i % colors.length]!);
    c.restore();
  }
}

function butterfly(c: Brush, x: number, y: number, s: Scene) {
  const { t } = s;
  c.save();
  c.translate(x, y);
  c.rotate(.21 * sin(10 * t));
  glow(c, 0, 0, 83, "#ffff8d97");
  const flap = .63 + .36 * sin(115 * t - 15 * ease(.78, 1, t));
  for (const side of [1, -1]) {
    c.save();
    c.scale(flap * side, .89);
    shape(c, "M0 -2 C-29 -52 -64 -37 -31 -3 Q-57 21 -26 22 Q-7 22 0 1Z", "#ffcd45", pearl, 3);
    shape(c, "M-4 -2 Q-49 -36 -29 -5 L-4 1 Q-38 2 -30 14 Q-18 20 -4 -2Z", "#ff733c");
    disc(c, -31, -22, 4, pearl);
    shape(c, "M0 0 Q1 -14 -10 -19", null, midnight, 1.8);
    c.restore();
  }
  disc(c, 0, 3, 3.8, midnight, 13);
  c.restore();
}

// The paws stay planted through anticipation and compression. Only the arc of
// the jump, from takeoff to contact, drives the stretch and the reaching paws.
function kitten(c: Brush, s: Scene, leap: number, crouch: number) {
  const { t, color } = s;
  const dark = /\bblack\b/.test(s.words);
  const stripes = dark ? "#192338" : "#691e296f";
  const soft = dark ? "#56647e" : pearl;
  const hip = -64 + 30 * crouch, shoulder = -75 + 42 * crouch - 10 * leap;
  const reach = 72 + 101 * leap, lift = -9 - 123 * leap;
  const wag = sin(18 * t) * 23;
  const coat = grade(c, 0, hip - 47, 0, hip + 53, color, color, dark ? "#202737" : "#883747");
  const tail = `M-77 ${hip} C-152 ${hip + 12} -147 ${-158 + wag + 77 * leap} -194 ${-120 + wag + 78 * leap}`;
  shape(c, tail, null, coat, 25);
  c.save();
  c.setLineDash([3, 22]);
  shape(c, tail, null, stripes, 9);
  c.restore();
  disc(c, -194, -120 + wag + 78 * leap, 13, pearl);
  // Far legs, then the spine and the closer pair of feet.
  const back = -63 - leap * 75;
  shape(c, `M-48 ${hip} Q-20 -31 ${back + 26} ${-10 - leap * 23} M24 ${shoulder} L${reach - 37} ${lift + 31 * leap}`, null, color, 24);
  shape(c, `M-48 ${hip} Q-20 -31 ${back + 26} ${-10 - leap * 23} M24 ${shoulder} L${reach - 37} ${lift + 31 * leap}`, null, "#5b193b50", 24);
  shape(c, `M-69 ${hip} Q-7 ${-82 + crouch * 39} 31 ${shoulder}`, null, coat, 81);
  disc(c, -64, hip, 49, coat, 43);
  shape(c, `M-61 ${hip - 26} Q-21 ${hip - 26} -26 ${hip + 17}`, null, "#47162f30", 8);
  shape(c, `M-64 ${hip} Q-44 -41 ${back} ${-11 - 22 * leap} M22 ${shoulder} Q32 -37 ${reach} ${lift}`, null, color, 31);
  disc(c, back + 6, -9 - leap * 22, 20, pearl, 11);
  disc(c, reach, lift, 19, pearl, 12);
  for (let i = 0; i < 3; i++) {
    const x = -80 + 23 * i;
    shape(c, `M${x} ${hip - 38} q5 42 16 -2 Z`, stripes);
  }
  const hx = 49 + 28 * leap + crouch * 10, hy = shoulder - 46 + sin(t * 12) * 4;
  const tilt = .09 - .26 * ease(.12, .31, t) + .3 * ease(.51, .65, t) - .32 * ease(.7, .94, t);
  c.save();
  c.translate(hx, hy);
  c.rotate(tilt);
  const head = "M-63 -9 L-59 -67 Q-58 -76 -49 -70 L-20 -49 Q7 -57 27 -46 L50 -64 Q60 -73 60 -58 L63 -6 C80 68 -80 70 -63 -9Z";
  shape(c, head, grade(c, 0, -61, 0, 53, dark ? "#5b677c" : "#ffcc85", color, color, dark ? "#17203d" : "#a43d3c"), "#ffdc9957", 3);
  shape(c, "M-53 -59 L-28 -42 L-54 -23Z M53 -53 L53 -24 L36 -40Z", "#95364a");
  shape(c, "M-23 -48 Q-13 -24 -11 -51 M-6 -51 Q4 -8 10 -50 M15 -49 Q17 -27 26 -45 M-62 -11 L-39 0 L-63 4 M-61 13 L-39 13 L-56 23", stripes);
  shape(c, "M-30 27 Q-35 12 -5 8 Q11 6 17 2 Q33 6 44 4 Q58 4 58 18 C48 45 -6 57 -30 27Z", soft);
  shape(c, "M8 7 Q17 3 26 7 Q18 21 8 7Z", "#5e243b");
  shape(c, "M5 21 Q16 24 17 13 Q21 23 27 18", null, "#5e243b", 2.8);
  const eyes = 1 - Math.max(0, 1 - Math.abs(t - .66) * 26, ease(.88, .94, t));
  for (const x of [-14, 41]) {
    if (eyes < .17) shape(c, `M${x - 9} -4 q10 -9 19 -1`, null, midnight, 4);
    else {
      disc(c, x, -10, 13, dark ? "#f3c153" : midnight, 17 * eyes);
      if (dark) disc(c, x + 2, -11, 7, midnight, 14 * eyes);
      disc(c, x + 3, -15, 4.7, pearl, 4.7 * eyes);
      disc(c, x - 3, -6, 1.9, pearl, 1.9 * eyes);
    }
  }
  shape(c, "M-15 12 L-75 6 M-15 19 L-72 29 M40 9 L81 -2 M40 16 L78 19", null, pearl, 2);
  c.restore();
  return { x: hx + 17 * cos(tilt) - 7 * sin(tilt), y: hy + 7 * cos(tilt) + 17 * sin(tilt) };
}

export function drawGarden(c: Brush, s: Scene): void {
  const { w, h, t, seed } = s;
  const ground = h * (w < h ? .677 : .757);
  const scale = (w < h ? 1.16 : 1.23) + .19 * ease(.61, .94, t);
  const phase = Math.max(0, Math.min(1, (t - .32) / .315));
  const leap = 4 * phase * (1 - phase);
  const crouch = ease(.16, .3, t) - ease(.3, .38, t) + .77 * (ease(.59, .658, t) - ease(.658, .75, t));
  const focus = s.x * w;
  const start = Math.max(259, focus - .163 * w);
  const x = start + (Math.max(start + 116, focus + .067 * w) - start) * phase - crouch * 9;
  const y = ground - leap * h * .241;
  c.save();
  c.lineJoin = c.lineCap = "round";
  clearing(c, s, ground);
  arbor(c, s, 1);
  arbor(c, s, -1);
  flowerbeds(c, s, ground, false);
  let targetX = focus, targetY = ground - h * .28;
  c.save();
  if (s.cat) {
    disc(c, x, ground + 3, 161 - 58 * leap, "#132d4552", 17 - 8 * leap);
    c.translate(x, y);
    c.scale(scale, scale);
    const nose = kitten(c, s, leap, crouch);
    targetX = x + nose.x * scale;
    targetY = y + nose.y * scale - 19;
  } else {
    const bloom = ease(.42, .82, t), size = 92 + 13 * bloom, height = h * .32;
    c.translate(focus, ground + 7);
    flower(c, s, height, size, bloom, /sunflower/.test(s.words) ? "#ffc62d" : s.color);
    targetX = focus + height * .09 * sin(t * 8 + size);
    targetY = ground - height * (.73 + .27 * bloom) - 13;
  }
  c.restore();
  flowerbeds(c, s, ground, true);
  const settle = ease(.68, .91, t);
  const lead = Math.max(focus + .215 * w, start + 299);
  const bx = .145 * w + (Math.min(w - 55, lead) - .145 * w) * ease(0, .56, t);
  const by = ground - h * (.234 + .031 * sin(20 * t)) -
    175 * Math.exp(-(((t - .48) * 7) ** 2)) - 53 * sin(t * 6) ** 2;
  const flyX = bx + (targetX - bx) * settle;
  const flyY = by + (targetY - by) * settle - (s.cat && w < h ? 91 * leap : 0);
  for (let i = 0; i < 54; i++) {
    const dustX = w * noise(seed + 5 * i) + 12 * sin(5 * t + i);
    const dustY = ground - h * (.47 * noise(i) + .075 * sin(6 * t + i));
    glint(c, dustX, dustY, 4.1 + 3.4 * sin(t * 7 + i), "#fff4acbd");
  }
  butterfly(c, flyX, flyY, s);
  c.restore();
}
