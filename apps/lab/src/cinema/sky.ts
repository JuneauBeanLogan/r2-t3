import { box, disc, glint, glow, grade, shape, tau } from "./paint.ts";
import type { Brush } from "./shot.ts";

const { sin, cos } = Math;
const ink = "#212342", shell = "#fff2d2";

// Tether meets the hand, paw or anchor, even as the wind bends the line.
export function kite(c: Brush, t: number, w: number, h: number, color = "#f15338") {
  const x = -.94 * w + 24 * sin(9 * t);
  const y = -h + 21 * cos(15 * t);
  c.save();
  shape(c, "M0 0Q" + .8 * x + " " + (.4 * y + 25 * sin(9 * t)) + " " + x + " " + y, null, shell, 2);
  c.translate(x, y);
  c.rotate(-.3 + .17 * sin(14 * t));
  c.beginPath();
  c.moveTo(0, 85);
  for (let i = 1; i < 68; i++) c.lineTo(-i * 2 + .36 * i * sin(.15 * i - t * 17), 85 + i * 2.2);
  c.strokeStyle = "#ffde8e";
  c.lineWidth = 4;
  c.stroke();
  for (let i = 7; i < 68; i += 10) {
    c.save();
    c.translate(-i * 2 + .36 * i * sin(.15 * i - t * 17), 85 + i * 2.2);
    c.rotate(-.41 + sin(i - t * 13));
    shape(c, "M-17-9L17 9V-9L-17 9Z", i % 20 < 10 ? color : shell);
    c.restore();
  }
  shape(c, "M0-86L73-14L0 92L-73-14Z", color, ink, 4);
  shape(c, "M0-84L0-8L-70-14ZM0-8L71-14L0 90Z", shell);
  shape(c, "M0-84V90M-71-14Q0-1 71-14", null, "#844549", 3);
  glint(c, 0, -8, 22, "#ffbf39");
  c.restore();
}

export function balloon(c: Brush, t: number, color = "#e84a32") {
  c.save();
  c.rotate(.072 * sin(t * 9));
  shape(c, "M-36 54L-17 144M36 54L17 144", null, ink, 4);
  box(c, -24, 137, 48, 35, 6, ink);
  box(c, -22, 136, 43, 32, 6, "#ac5239");
  for (let i = 0; i < 3; i++) box(c, -20, 142 + i * 8, 39, 4, 2, "#ef994e");
  shape(c, "M-22 96Q-161-41-68-112Q-5-156 66-112Q161-41 22 96Z",
    grade(c, -105, -86, 83, 65, shell, color, color, ink), ink, 3);
  shape(c, "M-15 95Q-114-117-11-131Q-34-76-7 95ZM8 95Q43-82 15-130Q103-92 16 95Z",
    grade(c, 0, -130, 0, 100, shell, "#ffcb64", "#de7e52"));
  shape(c, "M-92-60Q0-42 92-60M-81 4Q0 26 81 4", null, shell, 9);
  for (let i = -2; i <= 2; i++) glint(c, 35 * i, -13 - i * i * 3, 12, shell);
  box(c, -22, 89, 44, 11, 3, ink);
  const light = Math.max(0, sin(t * 11));
  glow(c, 0, 107, 60 + 64 * light, "#ff9025b3");
  disc(c, 0, 111, 7, shell, 10 + light * 9);
  c.restore();
}

export function bird(c: Brush, t: number, paper: boolean, color = shell) {
  if (paper) {
    shape(c, "M-131-62L156 0L-119 58L-80 6Z", color, ink, 3);
    shape(c, "M-80 6L156 0L-58 32Z", "#13224f98");
    shape(c, "M-80 6L-51 56L-39 27L156 0Z", "#1524447e");
    shape(c, "M-79 6L156 0", null, "#ffdf9c", 3);
    return;
  }
  // Two wings offset in depth. The tips follow the shoulders with a delay.
  const beat = tau * (t * 5.2 + .14 * sin(t * 12));
  const arm = -89 * sin(beat), tip = arm - 74 * sin(beat - .74);
  const wing = "M29 0Q19 " + arm + " -21 " + arm + "L-124 " + tip +
    "Q-58 " + (arm + 3) + " -37 " + (arm + 16) + "L-15 8Z";
  c.save();
  c.transform(-.62, 0, 0, .86, 20, 2);
  shape(c, wing, "#9fb5bb", ink, 2);
  c.restore();
  shape(c, "M-85 0L-131-24L-124 13L-67 11Q-3 48 57 11L99 5L85-6Q73-43 24-17Q-11-32-85 0Z", color, ink, 3);
  shape(c, "M84-9L115 0L83 7Z", "#ffae4c");
  disc(c, 66, -11, 4.5, ink);
  shape(c, wing, grade(c, 0, 0, -120, tip, color, "#f5b987", ink), ink, 2);
}

export function whale(c: Brush, t: number, color = "#307194") {
  const flap = 35 * sin(19 * t);
  shape(c, "M-126 0Q-186 " + flap + " -218 " + (flap - 64) + "Q-151 " + (flap - 68) + " -132 " + flap +
    "Q-202 " + (flap + 4) + " -192 " + (flap + 43) + "Q-132 " + (flap + 62) + " -106 11Z", color, ink, 3);
  shape(c, "M-153-8Q-99 20-51-30Q-7-91 105-79Q207-68 183 13Q145 99 12 76Q-72 55-111 18Z",
    grade(c, 0, -91, 0, 89, "#93e6d8", color, ink), ink, 3);
  shape(c, "M-65 34Q28 68 183 8Q141 100 13 76Z", grade(c, 30, 0, 95, 90, shell, "#84cfd3"));
  for (let i = 0; i < 8; i++) {
    const x = 32 + 17 * i;
    shape(c, "M" + x + " " + (46 - i * 4.6) + "q-2 14 -28 28", null, "#23778275", 3);
  }
  const open = 1 - .8 * Math.pow(Math.cos(t * 11), 50);
  disc(c, 126, -8, 11, ink, 11 * open);
  disc(c, 129, -12, 4, shell, 4 * open);
  shape(c, "M113 10Q127 24 176 2", null, ink, 3);
  c.save();
  c.translate(23, 16);
  c.rotate(.4 * sin(t * 18));
  shape(c, "M16 0Q-20 73-87 67Q-27-9 16 0Z", color, ink, 3);
  c.restore();
  for (let i = 0; i < 16; i++) disc(c, -44 + 8 * i, -22 - 21 * sin(i * .12) - 7 * cos(i * 7), 2 + i % 3, "#d2fff878");
}
