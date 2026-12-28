import { disc, ease, grade, shape, type Ink } from "./paint.ts";
import type { Brush } from "./shot.ts";

export type Animal = "fox" | "dog" | "rabbit" | "wolf" | "cat";

const { PI, sin, cos } = Math;
const line = "#261e38";
const cream = "#fff0c9";
const light = "#ffe8a1";
const coats: Record<Animal, string> = {
  fox: "#ee612b", dog: "#eda041", rabbit: "#f4e1c1", wolf: "#627998", cat: "#f58d37",
};

interface Pose {
  kind: Animal;
  coat: string;
  shade: string;
  t: number;
  stride: number;
  lift: number;
  bob: number;
}

interface Joint { x: number; y: number }

// A plum shadow mixed into the requested paint keeps a custom coat legible.
function shadow(coat: string) {
  const rgb = Number.parseInt(coat.slice(1, 7), 16);
  return `rgb(${(rgb >> 16) * .47 + 20}, ${((rgb >> 8) & 255) * .47 + 11}, ${(rgb & 255) * .47 + 26})`;
}

// Taper from the muscle at one joint down to the next.
function bone(c: Brush, a: Joint, b: Joint, start: number, end: number, color: Ink) {
  const angle = Math.atan2(b.y - a.y, b.x - a.x) + PI / 2;
  c.fillStyle = color;
  c.beginPath();
  c.arc(a.x, a.y, start, angle, angle + PI);
  c.arc(b.x, b.y, end, angle - PI, angle);
  c.fill();
}

function leg(c: Brush, { kind, coat, shade, stride, lift, bob }: Pose, rear: boolean, far: boolean) {
  // Opposite paws share the load in a trot. The rabbit pushes off with both hind feet together.
  const rabbit = kind === "rabbit";
  const diagonal = rabbit ? rear : rear !== far;
  const phase = stride / PI + .32 + (diagonal ? 1 : 0);
  const step = phase - 2 * Math.floor(phase / 2);
  const flight = step > 1 ? sin(PI * step) ** 2 * ease(0, .62, Math.abs(stride)) : 0;
  const reach = (step <= 1 ? 1 - 2 * step : 2 * ease(1, 2, step) - 1) * (rabbit ? 31 : 37);
  const root = { x: rear ? -45 : 39, y: rear ? -63 : -68 };
  const offset = far ? (rabbit ? 12 : 7 * lift) : 0;
  const paw = {
    x: root.x + reach * (1 - lift) + (rear ? 13 : 8) * lift - offset,
    y: -7 - bob - (far ? 3 : 0) - 20 * flight * (1 - lift) - (rear ? 21 : 15) * lift,
  };
  const fold = flight * (1 - lift) + lift;
  const extension = reach * (1 - lift);
  const ankle = {
    x: paw.x + (rear ? -11 - extension * .46 - 8 * fold : -7 - extension * .23 + 20 * fold),
    y: paw.y - (rear ? 16 : 13) + 6 * fold,
  };
  // Solve from planted feet. Hind shins are longer than thighs. Knees face
  // forward, elbows backward. An outstretched leg goes straight.
  const dx = ankle.x - root.x;
  const dy = ankle.y - root.y;
  const d2 = dx * dx + dy * dy;
  const along = rear ? Math.max(.16, .5 + (23 ** 2 - 37 ** 2) / (2 * d2)) : .5;
  const bend = (rear ? 1 : -1) * Math.sqrt(Math.max(0, (rear ? 23 : 29) ** 2 / d2 - along ** 2));
  const joint = { x: root.x + dx * along + dy * bend, y: root.y + Math.max(12, dy * along - dx * bend) };
  const hip = rear ? (rabbit ? 26 : 20) : 15;
  const fur = far ? shade : grade(c, 0, root.y - 7, 0, ankle.y + 8, coat, coat, shade);
  const sock = kind === "fox" ? "#452637" : far ? "#957984" : cream;
  const toe = rabbit && rear ? 16 : (kind === "dog" || kind === "wolf") ? 11.5 : 10;
  for (const edge of [2, 0]) {
    const legInk = edge ? line : fur;
    const pawInk = edge ? line : sock;
    // Let the upper thigh disappear into the flank instead of outlining a hinge.
    bone(c, root, joint, hip - edge / 2, (rear ? 13 : 10) + edge, legInk);
    bone(c, joint, ankle, 10 + edge, 6 + edge, legInk);
    bone(c, ankle, paw, 7 + edge, 6 + edge, pawInk);
    c.save();
    c.translate(paw.x, paw.y);
    c.rotate((rear ? -.65 : .7) * fold);
    disc(c, 3, 0, toe + edge, pawInk, 5 + edge);
    if (!far && !edge) disc(c, 7, 3, 1, "#46223484", 2.6);
    c.restore();
  }
  if (!far) bone(c, { x: ankle.x - 4, y: ankle.y - 1 }, { x: paw.x - 4, y: paw.y }, 1.7, .2, "#fff3bf55");
}

function tail(c: Brush, { kind, t, coat, stride, lift }: Pose) {
  c.save();
  c.translate(-55, -65);
  c.rotate(.14 * sin(24 * t) + .105 * sin(stride) - .13 * lift);
  c.transform(1, 0, .16 * cos(18 * t - .77), 1, 0, 0);
  if (kind === "rabbit") {
    c.translate(-9, -6);
    shape(c, "M-3 10C-19 21-40 5-35-9Q-41-19-27-22Q-16-33-5-23Q7-22 8-10Z", cream, line, 2.5);
    shape(c, "M-34-5Q-26 2-23-9Q-18-1-12-12L1 6Q-27 26-34-5", "#ca998b80");
  } else if (kind === "cat") {
    const tip = -41 + sin(22 * t) * 8;
    const arch = new Path2D();
    arch.moveTo(0, 0);
    arch.bezierCurveTo(-40, 42, -83, 19, -73, -21);
    arch.bezierCurveTo(-63, -61, tip + 17, -44, tip, -64);
    for (const [width, tint, striped] of [[21, line, false], [17, coat, false], [17, "#703037a3", true]] as const) {
      if (striped) {
        c.lineCap = "butt";
        c.setLineDash([10, 17]);
      }
      c.strokeStyle = tint;
      c.lineWidth = width;
      c.stroke(arch);
    }
    disc(c, tip, -64, 8.5, cream);
  } else if (kind === "dog") {
    c.rotate(.29 * sin(53 * t));
    shape(c, "M6 11C-32 13-70-15-68-54Q-56-55-48-36L-44-45Q-36-13 8-13Z", coat, line, 2.5);
    shape(c, "M-66-51Q-57-51-48-32L-44-40L-39-23L-52-30L-51-22Q-63-33-66-51", cream);
  } else {
    const fox = kind === "fox";
    if (!fox) c.rotate(-.37);
    c.scale(.78, 1);
    const brush = "M5-9C-38-21-50-47-107-28L-95-23L-109-16C-81-14-91 11-56 18L-62 22Q-19 36 9 6Z";
    shape(c, brush, grade(c, 0, -35, 0, 28, light, coat, coat), line, 2.5);
    shape(c, "M-86-9Q-48 18-42 6L-46 14Q-20 16 3 1L0 13Q-21 34-58 22L-51 18Q-73 13-86-9", "#32153654");
    shape(c, "M-102-28Q-84-34-63-32L-54-19L-63-22L-51-3L-69-10L-69 9Q-78-12-104-16L-90-23Z",
      fox ? cream : "#283455");
  }
  c.restore();
}

function body(c: Brush, { kind, coat }: Pose) {
  const rabbit = kind === "rabbit";
  const back = rabbit ? "M-69-49C-96-118-17-130 34-93" : "M-69-49C-92-128-5-80 34-97";
  const trunk = back + "Q72-119 61-58Q52-27 22-37Q-6-49-30-38Q-55-32-69-49Z";
  c.save();
  c.clip(shape(c, trunk, grade(c, 0, rabbit ? -121 : -104, 0, -72, light, coat, coat), line, 2.5));
  shape(c, "M-56-32Q-16-64 10-53Q37-46 65-65V-11H-56Z", "#fff1d9af");
  shape(c, back, undefined, light, 3);
  if (kind === "cat") {
    shape(c, "M-52-99L-37-99L-38-76ZM-28-99L-14-99L-8-63ZM-1-99L13-99L14-69Z", "#90373199");
  } else if (kind === "wolf") {
    shape(c, "M-68-83Q-39-76-21-69L-23-78L-8-69L-5-76L15-63L25-101H-68Z", "#13294170");
  }
  c.restore();
}

function bib(c: Brush, { kind, t, stride }: Pose) {
  if (kind === "fox" || kind === "wolf") {
    shape(c, "M-60-73L-52-67L-49-71L-41-65M-55-59L-50-56", undefined, "#ffebc640", 2.4);
    shape(c, "M25-93L19-82L32-86L23-67L35-73L30-54L40-60L46-37L54-49L60-44Q81-76 79-103Z",
      grade(c, 0, -86, 0, -40, "#d4ad9e", cream, "#ffdfa6"), "#58264094", 1.5);
  }
  if (kind === "dog") {
    shape(c, "M30-92Q34-73 61-64", undefined, "#922a39", 12);
    shape(c, "M30-93Q34-74 61-65", undefined, "#ff7353", 6);
    c.save();
    c.translate(57, -65);
    c.rotate(.32 * cos(stride) + .12 * sin(t * 17));
    disc(c, 0, 5, 3, cream, 6);
    disc(c, 0, 12, 8, line);
    disc(c, 0, 12, 6, "#ffcb52");
    disc(c, -2, 10, 2.8, cream);
    c.restore();
  }
}

function ear(c: Brush, { kind, t, stride, lift, coat }: Pose, far: boolean, turn: number) {
  c.save();
  c.translate((far ? 16 : -14) + 4 * turn, -19);
  const flick = ease(.044, 0, Math.abs(t - (far ? .22 : .73)));
  const swing = sin(stride - .6) * .105 - lift * .15 - flick * .43;
  if (kind === "rabbit") {
    c.rotate((far ? -.85 : -1.22) + swing * .58);
    c.scale(1, .88);
    shape(c, "M-10 11C-19-33-11-68 1-68C16-66 12-15 9 9Z", far ? "#b37f77" : coat, line, 2.6);
    shape(c, "M-4-5Q-12-53 1-62Q12-56 3-6Z", far ? "#df9990" : "#ef9588");
    shape(c, "M-11-11Q-17-55-1-67", undefined, light, 2.4);
  } else if (kind === "dog") {
    c.rotate(.31 + swing + .21 * cos(stride));
    shape(c, "M8-8C-21-22-30 17-34 27Q-37 51-7 41Q3 38 2 19Q9 11 8-8Z",
      grade(c, 0, -10, 0, 44, "#bb5926", "#8f3a26", "#562637"), line, 2.6);
    shape(c, "M-27 14Q-14 3-13-10M-30 23Q-26 42-12 31", undefined, "#fca64d", 2.4);
  } else {
    const cat = kind === "cat";
    c.rotate((far ? .44 : -.28) + swing);
    c.scale(far ? .74 : 1, cat ? .79 : kind === "wolf" ? .77 : .88);
    shape(c, "M-17 4Q-19-25-11-44Q3-44 18-7", far ? "#783641" : coat, line, 2.8);
    shape(c, "M-13-4L-10-33Q2-26 9-8Q2-12-13-4", cat ? "#ffaca4" : "#633544");
    shape(c, "M-10-4L-9-22L-2-12L-1-18L6-9", "#ffbea5");
    shape(c, "M-17-6Q-16-34-10-42", undefined, light, 2.6);
    if (!cat) shape(c, "M-15-32L-10-44Q-1-43 8-26L-6-33L-3-28Z", line);
  }
  c.restore();
}

function eyes(c: Brush, { kind, t, lift }: Pose, turn: number) {
  const iris = kind === "wolf" ? "#ffbc4d" : kind === "cat" ? "#77ebbe" : "#d98943";
  const open = 1 - ease(.016, .004, Math.min(Math.abs(t - .153), Math.abs(t - .785)));
  const x = 10 - turn * 5;
  c.save();
  c.translate(x, -4 - 2 * lift);
  shape(c, "M-8-11Q-3-17 5-14", undefined, "#462334", 2.7);
  c.scale(1, .11 + (kind === "wolf" ? .74 : .89) * open);
  disc(c, 0, 0, 7.8, line, 9.5);
  disc(c, 0, 1.6, 6.7, iris, 7.3);
  disc(c, 1.3, -.7, 5.6, "#1d1a32", 7.7);
  if (open > .3) {
    disc(c, -2, -4, 2.65, "#fffef3");
    disc(c, 3.6, 3, 1.35, light);
  }
  c.restore();
}

function head(c: Brush, p: Pose) {
  const { t, stride, lift, kind, coat } = p;
  const cat = kind === "cat";
  const rabbit = kind === "rabbit";
  const dog = kind === "dog";
  const fox = kind === "fox";
  const turn = ease(.18, .31, t) - ease(.33, .47, t) + ease(.86, .98, t);
  c.save();
  c.translate(71 + 1.5 * sin(stride), -100 + sin(t * 15) * 1.3);
  c.rotate(.05 * cos(stride) - .1 * lift - .1 * turn + .026 * sin(24 * t));
  c.scale(1 - turn * .085, 1);
  ear(c, p, true, turn);
  if (rabbit) ear(c, p, false, turn);
  const silhouette = rabbit || cat ? "M-33 6C-39-39 13-43 27-21L34-4Q45 14 13 24Q-26 32-33 6"
    : dog ? "M-32-5C-28-39 8-43 24-22L31-5Q55-8 47 9Q42 27 4 26Q-34 26-32-5"
    : "M-30-8C-23-40 10-43 26-21L31-7L49 1Q47 19 4 26L-28 20L-23 15L-42 13L-29 3L-37 0Z";
  shape(c, silhouette, grade(c, -11, -32, 0, 16, light, coat, coat), line, 2.7);
  const nose = rabbit || cat ? 34 : 47;
  if (dog) shape(c, "M-14-22Q6-39 12-26L6-22L16-18L11-2L-9 4Z", "#bb562acc");
  if (cat) shape(c, "M-8-29L-10-13L-1-29ZM3-29L2-20L10-28ZM-32-4L-16 0L-31 3Z", "#803227ab");
  if (kind === "wolf") shape(c, "M-15-24Q-6-37 15-29L27-17L10-20L-3 0Z", "#39445e");
  shape(c, cat || rabbit ? "M-31 6Q1 19 21 4L34-3Q43 13 12 23Q-24 31-31 6"
    : dog ? "M-24 10C7 16 10 17 26-4Q50-6 47 8Q42 26 5 24Q-18 23-24 10"
    : "M-37 12Q4 8 8 11Q23 10 30-6L47 2Q43 19 3 24L-24 19L-19 14Z", cream);
  eyes(c, p, turn);
  if (!rabbit) ear(c, p, false, turn);
  disc(c, -2 - 6 * turn, 8, 7.5, "#f486666e", 3.8);
  c.translate(nose - turn, 2 + .63 * sin(43 * t));
  shape(c, "M-7-4Q-2-7 3-3Q5 1-1 5Q-6 4-7-4", cat || rabbit ? "#e77875" : line, line, 1.6);
  disc(c, -3.8, -2, 1.5, "#ffffff91", 1);
  if (dog) {
    c.save();
    c.translate(-15, 11);
    c.rotate(.16 * sin(34 * t) + .12 * cos(stride));
    shape(c, "M-6 0Q-5 17 1 14Q8 14 7-1Z", "#f77977", line, 2);
    shape(c, "M1 2L1 7", undefined, "#b43b4e", 1.5);
    c.restore();
  }
  shape(c, "M-1 5Q-12 16-23 9", undefined, line, 2.4);
  if (cat || rabbit) shape(c, "M-17 8L-44 3M-15 12L-49 15M-17 15L-41 22", undefined, "#623842", 1.4);
  else if (fox || dog) {
    for (const x of [-19, -14, -9]) disc(c, x, x === -14 ? 6 : 3, 1.25, "#6c2e3a");
  }
  c.restore();
}

/** Feet touch y=0. Pass unwrapped radians, with 0 at rest and one full turn
 * per 148 units of travel. Lift tucks the legs under the airborne body. */
export function drawAnimal(c: Brush, actor: Animal, t: number, stride: number, lift: number, color?: string): void {
  const bob = sin(t * 18) - sin(stride) ** 2 * 4;
  const coat = color ?? coats[actor];
  const pose: Pose = { kind: actor, coat, shade: shadow(coat), t, stride, lift, bob };
  c.save();
  c.translate(0, bob);
  c.lineJoin = c.lineCap = "round";
  c.setLineDash([]);
  tail(c, pose);
  leg(c, pose, true, true);
  leg(c, pose, false, true);
  body(c, pose);
  leg(c, pose, true, false);
  leg(c, pose, false, false);
  bib(c, pose);
  head(c, pose);
  c.restore();
}
