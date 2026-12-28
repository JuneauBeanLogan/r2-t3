import { drawAnimal } from "./animals.ts";
import type { Actor } from "./casting.ts";
import { drawLandscape, foreground, type Location } from "./landscape.ts";
import { box, disc, ease, glint, glow, noise, shape, tau, vignette } from "./paint.ts";
import type { Brush, Shot } from "./shot.ts";
import { balloon, bird, kite, whale } from "./sky.ts";
import type { Story } from "./story.ts";
import { motor, skateboard, train, traveller } from "./travellers.ts";

type Frame = Story & Shot;
const { sin, cos } = Math;
const wrap = (n: number, m: number) => ((n % m) + m) % m;

function atmosphere(c: Brush, s: Location, flies: boolean) {
  const { t, w, h, travel, rain, snow, seed } = s;
  for (let i = 0; i < (rain ? 395 : snow ? 245 : flies ? 43 : 0); i++) {
    const depth = noise(i + seed) + .17;
    const x = wrap(w * noise(i + 55) - travel * depth - t * (rain ? 1500 : 70) + sin(6 * t + i) * 18, w + 30) - 15;
    const y = wrap(h * noise(i - seed + 483) + t * (rain ? 8700 : snow ? 851 : -94) * depth, h + 80) - 40;
    if (rain) {
      c.fillStyle = depth > .8 ? "#daffff81" : "#c6f7ff44";
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - 9 * depth, y + 39 * depth);
      c.lineTo(x + 2 * depth, y);
      c.fill();
    } else if (snow) {
      disc(c, x, y, 4.4 * depth, depth > 1 ? "#fffefa92" : "#f6ffffd6");
    } else {
      const size = 2 + 2 * sin(t * 12 + i);
      glow(c, x, y, 34 * depth, "#ffe15b97");
      disc(c, x, y, size + .3, "#fffec0");
    }
  }
  if (rain) for (let i = 0; i < 38; i++) {
    const a = (i * .173 + 12 * t) % 1;
    const x = wrap(noise(i + 9) * w - travel, w);
    const y = h * (.69 + .19 * noise(i + 12));
    disc(c, x, y, 22 * a, "#8ed8ea5e", 3 * a);
    disc(c, x, y, 17 * a, "#214568a0", 2 * a);
    if (a < .34) disc(c, x - 8 * a, y - 18 * a, 1.9, "#c2f7ff");
  }
}

function splash(c: Brush, x: number, y: number, time: number) {
  if (time < 0 || time >= 1) return;
  c.save();
  c.globalAlpha = 1 - time;
  for (let i = 0; i < 80; i++) {
    const u = noise(i) * 2 - 1;
    const v = noise(i + 17);
    disc(c, x + u * (55 + time * 280), y - 4 * v * time * (1 - time) * 139, v * 6 + .5, "#edfffb");
  }
  disc(c, x, y, 34 + time * 241, "#c7ffff", 6 + time * 11);
  disc(c, x, y, 26 + time * 226, "#458da2", 3 + time * 8);
  c.restore();
}

function breach(c: Brush, s: Frame, x: number, size: number, sign: number) {
  const { t, h, cast } = s;
  const water = cast.place === "coast" && !/\b(?:fly\w*|flies|sky|clouds?)\b/.test(s.words);
  const crest = 1 - ((t - .49) / .32) ** 2;
  const y = water ? h * .569 : h * .48;
  const body = water ? y - Math.max(-.32, crest) * h * .29 : y + 47 * cos(t * 5);
  c.save();
  if (water) {
    c.beginPath();
    c.rect(0, 0, s.w, y);
    c.clip();
  }
  c.translate(x, body);
  c.scale(size * sign, size);
  c.rotate(water ? 2.5 * (t - .49) : .15 * sin(t * 6));
  whale(c, t, cast.tint);
  c.restore();
  if (water) {
    splash(c, x - sign * 64, y, (t - .147) / .33);
    splash(c, x + sign * 69, y, (t - .672) / .32);
  }
}

function actor(c: Brush, s: Frame, role: Actor, stride: number, distance: number, lift: number) {
  const { t, cast } = s;
  const { tint } = cast;
  if (role === "car") return motor(c, distance, tint);
  if (role === "train") return train(c, distance, t, tint);
  if (role === "bird") return bird(c, t, /\b(?:paper|origami)\b/.test(s.words), tint);
  if (role === "balloon") return balloon(c, t, tint);
  if (role === "whale" || role === "kite") return;
  if (cast.skate) {
    skateboard(c, distance);
    c.translate(0, -23);
  }
  if (cast.kite) {
    c.save();
    c.translate(12, -85);
    kite(c, t, 135, 228, cast.kiteColor);
    c.restore();
  }
  if (role === "robot" || role === "astronaut") traveller(c, t, stride, lift, cast.skate, role === "astronaut", tint);
  else drawAnimal(c, role, t, cast.skate ? 0 : stride, lift, tint);
}

// Ground, shadow, rider and camera all derive their position from the
// same distance. Direct seeking to a frame reproduces the same pose.
export function drawJourney(c: Brush, s: Frame) {
  const { seed, w, h, t, cast, motion } = s;
  const { actor: role, place, rain, snow, sunset, still, slow, skate } = cast;
  const tall = h > w;
  const sign = cast.reverse ? -1 : 1;
  const air = role === "balloon" || role === "bird" || role === "whale";
  const vehicle = role === "car" || role === "train";
  const size = (tall ? 1.53 : 1.16) * (s.style === "miniature" ? .77 : vehicle ? 1.08 : 1);
  const cycles = role === "robot" || vehicle || skate ? 11 : 8;
  const phase = still ? 0 : .82 * t + .18 * ease(.03, .94, t);
  const locked = motion === "Locked";
  const distance = phase * (locked ? .83 * w / size : 148 * cycles) * (slow ? .5 : 1);
  const pan = role && role !== "kite" ? (air ? .35 : .18) : .08;
  const span = still ? 0 : locked ? (slow ? .415 : .83) : pan;
  const x = w * (s.x + (phase - .5) * span * sign);
  const travel = locked || still ? 0 : !role || role === "kite" ? 175 * t
    : sign * (distance * size - phase * span * w);
  const scene = { ...s, place, travel, snow, rain, sunset };
  c.lineCap = c.lineJoin = "round";
  drawLandscape(c, scene);
  const feet = h * .74;

  if (role === "kite") {
    c.save();
    c.translate(w * s.x + sign * w * .17, feet);
    c.scale(size * sign, size);
    kite(c, t, .18 * w / size, (.24 + .19 * ease(.05, .81, t)) * h / size, cast.kiteColor);
    c.restore();
  } else if (role === "whale") breach(c, s, x, size, sign);
  else if (role) {
    if (role === "train") {
      box(c, 0, feet - 4, w, 8, 0, "#292341");
      box(c, 0, feet - 5, w, 3, 0, "#e5aa76");
    }
    const jump = cast.jump || (!still && (skate || role === "rabbit" || role === "astronaut"));
    const duration = role === "astronaut" ? .34 : skate ? .136 : .102;
    const f = (t - .56) / duration;
    const lift = jump ? Math.max(0, 1 - f * f) : 0;
    const bounce = role === "rabbit" && !still ? 15 * (1 - cos(tau * distance / 148)) : 0;
    const y = air ? h * (.51 - ease(.01, .9, t) * .19) + 18 * sin(12 * t)
      : feet - (lift * (role === "astronaut" ? 181 : 100) + bounce) * size;
    const slant = air ? -.08 * sin(9 * t) : lift * f * .86;
    c.save();
    c.translate(x, feet);
    c.scale(size * sign, size);
    disc(c, 0, 2, (air ? 89 : 154) * (1 - .45 * lift), air ? "#0c2c3b29" : "#0e142969", 12);
    c.restore();
    if (cast.ball) {
      const ballX = x + sign * (162 + 24 * sin(9 * t)) * size;
      const ballY = feet - size * (21 + Math.abs(52 * sin(t * 14)));
      disc(c, ballX, feet, 34, "#19182052", 6);
      disc(c, ballX, ballY, 21 * size, cast.ballColor ?? "#e54438");
      disc(c, ballX - size * 6, ballY - size * 9, 6 * size, "#ffda8a");
    }
    const pose = (mirror: boolean) => {
      c.save();
      if (mirror) {
        c.translate(0, feet * 2);
        c.scale(1, -1);
        c.globalAlpha = .15;
      }
      c.translate(x, y);
      c.scale(size * sign, size);
      c.rotate(slant);
      actor(c, s, role, tau * distance / 148, distance, lift);
      c.restore();
    };
    if (rain && !air && !vehicle) pose(true);
    pose(false);
    if (!air && !still && !lift) for (let i = 0; i < 18; i++) {
      const a = (3.8 * phase + noise(seed + i)) % 1;
      const u = x - sign * (91 + a * (126 + 30 * cos(i))) * size;
      const v = feet - a * (1 - a) * (44 + noise(i + 11) * 106);
      disc(c, u, v, 5 * (1 - a), snow || rain ? "#fffefa99" : "#ffeaad79");
    }
  }
  if (/\b(?:shooting stars?|meteor\w*)\b/.test(s.words)) {
    const u = w * (-.1 + t * 1.6), v = h * (.03 + .35 * t);
    shape(c, "M" + u + " " + v + "l-214-63 211 54Z", "#fff4bb8c");
    glint(c, u, v, 24, "#ffffda");
  }
  atmosphere(c, scene, cast.fireflies);
  foreground(c, scene);
  if (s.style !== "natural") vignette(c, w, h);
}
