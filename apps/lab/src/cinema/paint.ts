import type { Brush } from "./shot.ts";

export type Ink = string | CanvasGradient;
const { sin } = Math;
export const tau = Math.PI * 2;

// Every motion has a closed form so a seek or skipped frame never changes the take.
export function ease(a: number, b: number, t: number) {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

export function noise(i: number) {
  const n = sin(i * 12.9898) * 43758.5453;
  return n - Math.floor(n);
}

export function grade(c: Brush, x0: number, y0: number, x1: number, y1: number, ...stops: string[]) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((tone, i) => g.addColorStop(i / (stops.length - 1), tone));
  return g;
}

export function box(c: Brush, x: number, y: number, w: number, h: number, r: number, paint: Ink) {
  c.fillStyle = paint;
  if (!r) return c.fillRect(x, y, w, h);
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

export function shape(c: Brush, d: string, fill?: Ink | null, stroke?: Ink, width = 1) {
  const path = new Path2D(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(path);
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke(path);
  }
  return path;
}

export function disc(c: Brush, x: number, y: number, r: number, paint: Ink, height = r) {
  c.beginPath();
  c.ellipse(x, y, r, height, 0, 0, tau);
  c.fillStyle = paint;
  c.fill();
}

export function arc(c: Brush, r: number, start: number, end: number, width: number, paint: Ink) {
  c.beginPath();
  c.arc(0, 0, r, start, end);
  c.strokeStyle = paint;
  c.lineWidth = width;
  c.stroke();
}

export function glow(c: Brush, x: number, y: number, r: number, color: string, height = r) {
  if (r <= 0 || height <= 0) return;
  c.save();
  c.translate(x, y);
  c.scale(1, height / r);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + "00");
  box(c, -r, -r, 2 * r, 2 * r, 0, g);
  c.restore();
}

export function glint(c: Brush, x: number, y: number, r: number, paint: Ink) {
  c.beginPath();
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x, y, x + r * .7, y);
  c.quadraticCurveTo(x, y, x, y + r);
  c.quadraticCurveTo(x, y, x - r * .7, y);
  c.quadraticCurveTo(x, y, x, y - r);
  c.fillStyle = paint;
  c.fill();
}

export function cat(c: Brush, t: number) {
  const ink = "#08182e";
  const gold = "#ffc96f";
  c.save();
  c.beginPath();
  c.moveTo(64, -13);
  c.bezierCurveTo(122, -8, 63 + sin(21 * t) * 24, 52, 119, 61);
  c.strokeStyle = ink;
  c.lineWidth = 13;
  c.lineCap = "round";
  c.stroke();
  disc(c, 38, -19, 55, ink, 22 + sin(20 * t));
  c.rotate(.08 * sin(t * 11));
  shape(c, "M-28-24L-31-56L-8-39H7L30-56L27-17Q22 4 0 4Q-28 4-28-24Z", ink);
  for (const x of [-12, 12]) {
    const open = ease(.06, .17, t);
    disc(c, x, -19, 5, gold, 1 + open * 5);
    if (open) disc(c, x - 1, -19, 1.5, ink, open * 5);
    disc(c, x, 1, 8, "#e8cfb7", 5);
  }
  c.restore();
}

export function vignette(c: Brush, w: number, h: number) {
  const edge = c.createRadialGradient(w * .5, h * .5, 208, w * .5, h * .5, 755);
  edge.addColorStop(0, "#04143000");
  edge.addColorStop(1, "#030827db");
  box(c, 0, 0, w, h, 0, edge);
}
