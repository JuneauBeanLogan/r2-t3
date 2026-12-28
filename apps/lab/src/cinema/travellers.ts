import { box, disc, ease, glow, grade, shape, tau } from "./paint.ts";
import type { Brush } from "./shot.ts";

const { sin, cos } = Math;
const cream = "#fff1c9", ink = "#141a32", brass = "#f89f52";

// Origin is on the road. Wheels turn by distance so the deck doesn't
// slide across the ground during an acceleration or a landing.
export function skateboard(c: Brush, distance: number) {
  shape(c, "M-99-35Q-85-19-66-19H67Q87-19 100-36", null, ink, 11);
  shape(c, "M-99-37Q-85-21-66-21H67Q87-21 100-38", null, "#ff9c47", 6);
  for (const x of [-60, 59]) {
    c.save();
    c.translate(x, -9);
    c.rotate(distance / 9);
    disc(c, 0, 0, 10, ink);
    disc(c, 0, 0, 8, cream);
    disc(c, 0, 0, 4, brass);
    disc(c, 0, -6, 2, "#e34a4d");
    c.restore();
  }
}

export function traveller(c: Brush, t: number, stride: number, lift: number, skate: boolean,
  astronaut: boolean, color = astronaut ? "#fff5de" : "#ffbc44") {
  const brassEdge = astronaut ? "#ff6947" : "#ffdfa2";
  const bend = lift * 19;
  const up = -43 + Math.abs(sin(stride)) * 5 - bend + 2 * sin(16 * t);
  const half = (i: number) => stride + (i < 0 ? Math.PI : 0);
  c.save();
  c.lineCap = c.lineJoin = "round";
  if (!skate && !astronaut) {
    // An independent little caster below a spring-mounted carriage.
    disc(c, 0, -24, 24, ink);
    disc(c, 0, -24, 16, "#7c6574");
    disc(c, 0, -24, 10, cream);
    disc(c, sin(stride) * 9, -24 - cos(stride) * 9, 4, "#fb6746");
    box(c, -9, up - 10, 18, 32, 7, "#243955");
  } else for (const i of [1, -1]) {
    const swing = skate ? 0 : sin(half(i)) * 21;
    const x = (skate ? 30 : 17) * i + swing;
    const y = Math.min(-10, -10 - bend - (skate ? 0 : Math.max(0, cos(half(i))) * 16));
    shape(c, "M" + (i * 15) + " " + (up - 8) + "L" + x + " " + y, null, ink, 22);
    disc(c, x, (y + up) / 2, 10, i < 0 ? color : "#b3998d");
    box(c, x - 14, y - 7, 35, 17, 6, ink);
    box(c, x - 12, y - 6, 32, 11, 5, i === 1 ? "#bd6144" : brassEdge);
  }
  c.translate(0, up);
  c.rotate(.09 + .04 * sin(stride));
  function arm(i: number) {
    const a = skate ? .84 + .14 * sin(11 * t) : .28 + .62 * sin(half(i));
    const x = i * (32 + (a + lift * .61) * 36);
    const y = -6 - 44 * lift - (skate ? 31 : 0);
    shape(c, "M" + (i * 30) + " -42Q" + (x - 7) + " -46 " + x + " " + y, null, ink, 15);
    disc(c, x, y, 14, ink);
    disc(c, x, y - 2, 11, i < 0 ? cream : brass);
  }
  arm(1);
  box(c, -54, -68, 34, 55, 10, ink);
  box(c, -51, -64, 29, 47, 8, astronaut ? "#a5c7d4" : "#c85b3e");
  box(c, -38, -67, 81, 73, 21, ink);
  box(c, -34, -63, 73, 64, 17, grade(c, 0, -62, 12, 0, cream, color, "#ba6248"));
  box(c, 5, -40, 29, 21, 5, ink);
  for (let i = 0; i < 3; i++) box(c, 10 + 7 * i, -35, 4, 10, 1, i < 2 ? "#9df8ea" : brassEdge);
  arm(-1);
  const flap = 12 * sin(t * 27);
  shape(c, "M0-54Q-55-84-94 " + (-70 + flap) + "L-127-86L-108-69L-125-59Q-67 " + (-36 + flap) + " -7-42Z", "#c83939");
  shape(c, "M-35-61Q-55-77-96 " + (-64 + flap) + "L-121-82", null, "#ff9b4a", 4);
  box(c, -39, -68, 79, 19, 9, "#e8503b");
  c.translate(6, -103);
  c.rotate(-.18 * sin(3.2 * t) - .14 * lift - .12 * ease(.74, .97, t));
  if (!astronaut) {
    shape(c, "M-19-28L-35-74", null, ink, 5);
    glow(c, -35, -74, 27, "#ffe165ba");
    disc(c, -35, -74, 8, "#ff634d");
    disc(c, -36, -75, 5, cream);
  }
  const radius = astronaut ? 49 : 25;
  box(c, -62, -49, 123, 95, radius, ink);
  box(c, -58, -45, 115, 86, radius, grade(c, 0, -50, 15, 35, "#fffde1", color, "#d38557"));
  box(c, -36, -35, 95, 66, radius, ink);
  box(c, -33, -32, 89, 60, radius, grade(c, 0, -34, 0, 33, "#306789", "#08172c", "#14415c"));
  shape(c, "M-25-17Q-15-32 32-25", null, "#caefec98", 4);
  disc(c, -47, 4, 15, ink);
  disc(c, -46, 4, 11, brassEdge);
  disc(c, -46, 4, 5, "#ffe9c9");
  const look = 7 - 8 * ease(.72, .97, t);
  if (astronaut) {
    shape(c, "M-28 7Q-7-6 16 3T54-2Q54 28 14 27Q-19 26-28 7", "#fff5bd4d");
    disc(c, 25, -12, 8, cream);
    glow(c, 25, -12, 27, "#ffce6aa9");
  } else for (const x of [-6, 24]) {
    const blink = Math.exp(-(((t - .32) * 65) ** 2)) + Math.exp(-(((t - .84) * 55) ** 2));
    glow(c, x + look, -4, 18, "#22f5fb98");
    disc(c, x + look, -4, 6, "#acfff8", 11 - 10 * blink);
  }
  c.restore();
}

function wheel(c: Brush, x: number, radius: number, distance: number) {
  c.save();
  c.translate(x, -radius);
  c.rotate(distance / radius);
  disc(c, 0, 0, radius, ink);
  disc(c, 0, 0, radius * .7, "#dcb690");
  disc(c, 0, 0, radius * .6, "#384359");
  for (let i = 0; i < 6; i++) {
    c.rotate(tau / 6);
    box(c, -2, -radius * .59, 4, radius * .56, 2, "#ffcf86");
  }
  disc(c, 0, 0, 7, cream);
  c.restore();
}

export function motor(c: Brush, distance: number, color = "#ef4d39") {
  glow(c, 164, -38, 131, "#fff6b898", 22);
  shape(c, "M140-53L366-25L366 1L139-43Z", grade(c, 143, 0, 366, 0, "#ffefb1d6", "#ffdd7900"));
  shape(c, "M-166-78L-91-84L-37-124Q-11-136 42-120L98-78L135-72Q167-61 164-19H-159Z", ink);
  shape(c, "M-157-75L-86-79L-37-119Q-12-130 39-116L97-75L137-67Q154-60 157-25H-154Z",
    grade(c, 0, -112, 0, -6, cream, color, color, ink));
  const glass = grade(c, 0, -117, 0, -65, "#3a99aa", ink);
  shape(c, "M-69-79L-31-114L-7-115L-6-78ZM2-115L34-112L80-77L6-78Z", glass, ink, 3);
  shape(c, "M20-112L33-110L72-81L61-81Z", "#a5ede97c");
  shape(c, "M-151-72Q-44-65 129-67", null, "#fff4c8", 3);
  box(c, -55, -62, 23, 5, 2, ink);
  box(c, -157, -40, 317, 5, 2, "#ffeed5a1");
  box(c, -169, -65, 19, 14, 4, "#e9473e");
  box(c, 134, -59, 19, 14, 4, cream);
  glow(c, -162, -59, 52, "#ff3024bd");
  glow(c, 147, -54, 40, "#fffbcdce");
  for (const x of [-95, 98]) wheel(c, x, 34, distance);
}

export function train(c: Brush, distance: number, t: number, color = "#e04c36") {
  for (let i = 1; i <= 5; i++) {
    const x = -126 - 223 * i;
    box(c, x, -127, 214, 102, 9, ink);
    box(c, x + 4, -117, 206, 84, 6, color);
    box(c, x, -70, 214, 14, 0, cream);
    for (let j = 0; j < 6; j++) box(c, x + 12 + j * 32, -106, 25, 31, 4, "#ffe79f");
    for (const wheelX of [x + 29, x + 180]) wheel(c, wheelX, 20, distance);
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18 + t * 1.65) % 1;
    c.globalAlpha = (1 - a) * .65;
    disc(c, 91 - a * 412, -146 - Math.sqrt(a) * 141 + sin(i * 73 + a * 14) * 11, 16 + a * 73, "#fffaec");
  }
  c.globalAlpha = 1;
  box(c, -135, -126, 107, 110, 6, color);
  box(c, -126, -119, 45, 57, 5, ink);
  box(c, -119, -112, 32, 45, 3, "#ffde88");
  box(c, -146, -139, 123, 15, 6, ink);
  box(c, -38, -112, 173, 78, 33, grade(c, 0, -110, 0, -23, "#70a098", "#193846", ink));
  for (const x of [-12, 36, 97]) box(c, x, -110, 7, 74, 2, "#ddac63");
  box(c, 74, -148, 33, 45, 2, ink);
  box(c, 66, -151, 49, 12, 4, brass);
  box(c, -145, -43, 296, 19, 4, color);
  shape(c, "M112-29H144L176-3H116Z", ink);
  disc(c, 127, -82, 14, brass);
  disc(c, 127, -82, 10, cream);
  glow(c, 134, -82, 124, "#ffe391ad");
  for (const x of [-95, -18, 58]) wheel(c, x, 31, distance);
  const a = distance / 31;
  box(c, -101 + 11 * cos(a), -35 + 11 * sin(a), 163, 8, 4, cream);
}
