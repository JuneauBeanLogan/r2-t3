import type { Brush, Shot } from "./shot.ts";
import { disc, ease, glint, glow, grade, noise, shape } from "./paint.ts";

const { cos, sin, PI } = Math;
const ink = "#132747";
const gold = "#ffc363";
const pearl = "#fff6d5";

// Composite the smooth sky colours at low resolution. The same small buffer
// is reused and fully repainted on every seek. Keep the fine line art crisp.
const haze = typeof OffscreenCanvas === "function"
  ? new OffscreenCanvas(256, 448).getContext("2d", { alpha: false }) : null;

function sky(brush: Brush, s: Shot, side: number, orbit: number) {
  const c = haze ?? brush;
  const { t, w, h, seed, night, style } = s;
  c.save();
  if (haze) c.scale(haze.canvas.width / w, haze.canvas.height / h);
  const horizon = h * (.66 + .6 * ease(.14, .56, t));
  if (orbit < 1) {
    c.fillStyle = night ? grade(c, 0, 0, 0, horizon, "#09133c", "#245398", "#6ddbd7", "#fbbda7")
      : style === "natural" ? grade(c, 0, 0, 0, horizon, "#1761a8", "#64c2ec", "#fff1c2")
      : style === "cinematic" ? grade(c, 0, 0, 0, horizon, "#242551", "#b54460", "#fb804a", "#ffc365")
      : grade(c, 0, 0, 0, horizon, "#293e86", "#a778a6", "#ff997c", "#ffe394");
    c.fillRect(0, 0, w, h);
  }
  c.globalAlpha = orbit;
  c.fillStyle = grade(c, 0, 0, 0, h, "#050d2b", "#14245d", "#1864a0");
  c.fillRect(0, 0, w, h);
  c.globalAlpha = night || s.stars ? 1 : orbit;
  if (s.aurora) {
    for (let i = 0; i < 6; i++) {
      const y = h * (.21 + i * .014);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, y);
      c.bezierCurveTo(w * .45, y + h * (.49 + .18 * sin(6 * t + i / 3)), w * .48, y - h * .31, w, y * 1.4);
      c.lineTo(w, 0);
      c.fillStyle = grade(c, 0, 0, 0, h * .45, "#6affcc00", "#6affcc27");
      c.fill();
    }
  }
  c.globalAlpha = 1 - ease(.16, .37, t);
  const sunX = w * (.5 + side * .27);
  const sunY = horizon * .53;
  glow(c, sunX, sunY, 425, night ? "#6beaffaa" : "#ffbf67ff");
  const yEdge = t > .375 ? planetRim(c, s, side) : undefined;
  c.restore();
  if (haze) {
    brush.save();
    brush.imageSmoothingEnabled = !!yEdge || s.aurora;
    brush.drawImage(haze.canvas, 0, 0, w, h);
    brush.restore();
  }

  brush.save();
  brush.globalAlpha = night || s.stars ? 1 : orbit;
  brush.fillStyle = "#fff8e7ad";
  for (let i = 1; i <= (s.stars ? 190 : 125); i++) {
    const x = noise(i + seed) * w;
    const y = ((noise(seed - i) + orbit * .116 + t * .04) % 1) * h;
    if (yEdge && y > yEdge(x)) continue;
    const r = 1.15 + .8 * cos(i * 30 + 16 * t);
    if (i % 16) brush.fillRect(x - r, y - r, 2 * r, 2 * r);
    else glint(brush, x, y, 4 * r, "#fff8e7ad");
  }
  brush.globalAlpha = 1 - ease(.16, .37, t);
  disc(brush, sunX, sunY, night ? 55 : 85, night ? "#ebfff5" : "#ffefac");
  if (night) {
    disc(brush, sunX - 21, sunY - 15, 10, "#80bdcf44");
    disc(brush, sunX + 26, sunY + 14, 15, "#80bdcf33");
  } else {
    for (let i = 0; i < 4; i++) disc(brush, sunX, sunY + 27 + i * 12, 128 - i * 17, "#ffbe8989", 2 + i / 2);
  }
  brush.restore();
}

// Overlapping ridges slide out at different speeds as the camera lifts off.
function ridges(c: Brush, { w, h, t, night, seed }: Shot) {
  for (let i = 0; i < 3; i++) {
    const level = h * (.56 + i * .1 + ease(.14, .39 - .032 * i, t));
    if (level > h + 250) continue;
    const step = w / 9;
    const ridge = night ? ["#3b7497", "#1b4b6e", ink] : ["#d67877", "#944869", "#563251"];
    const peak = (n: number) => level - 153 * noise(seed + 11 * i + n) + 58 * sin(PI * n / 9);
    for (let n = -1; n < 11; n++) {
      const x = n * step;
      const y = peak(n);
      c.fillStyle = ridge[i]!;
      c.beginPath();
      c.moveTo(x - 1, h);
      c.lineTo(x - 1, y);
      c.lineTo(x + step * .22, y + 22);
      c.lineTo(x + step + 1, peak(n + 1));
      c.lineTo(x + step + 1, h);
      c.fill();
      if (i < 2 && y < peak(n + 1)) {
        c.save();
        c.translate(x, y);
        shape(c, "M0 0L18 23L34 51L19 43L11 51L4 32Z", i ? "#eeb3ac52" : "#fff0bd87");
        c.restore();
      }
      if (i === 2) {
        for (let j = 0; j < 5; j++) {
          c.fillStyle = noise(n + j) < .5 ? "#ffe292" : "#f2bc8278";
          c.fillRect(x + j * 6, y + 32 + 16 * noise(i * n + j), 3, 3);
        }
      }
    }
  }
}

function cloud(c: Brush, x: number, y: number, scale: number, night: boolean, paper: boolean) {
  c.save();
  c.translate(x, y);
  c.scale(scale, Math.abs(scale) * .92);
  const rim = night ? "#aefffe" : "#fff5ca";
  const core = night ? "#5294c0" : "#ffad8b";
  const shade = night ? "#243871" : "#c16c88";
  const edge = "M-325 53Q-303 20-255 29Q-238-22-167-16C-165-61-128-83-79-72C-37-202 113-163 109-56Q170-88 215 6Q263-13 281 28Q325 23 335 56";
  const base = "Q246 97 183 67Q96 119 23 71Q-51 109-100 71Q-146 100-211 60Q-267 83-325 53";
  shape(c, edge + base, paper ? core : grade(c, 0, -145, 0, 30, rim, core), rim, 3);
  shape(c, "M-295 54Q-245 19-180 38Q-156-4-86 14Q-77-54-13-26Q19-100 111-19Q165-34 191 34Q275 15 335 56" + base, shade + "91");
  c.restore();
}

function vapour(c: Brush, s: Shot, foreground: boolean) {
  const { t, h, w, night, seed, style } = s;
  const altitude = ease(.12, .6, t);
  for (let i = 0; i < 8; i++) {
    const near = i >= 6;
    if (near !== foreground) continue;
    const right = i % 2;
    const scale = near ? w / 430 : .59 + noise(seed + 31 + i) * .89;
    const y = h * (near ? 4.47 * (altitude - .64) + right * .122 : .58 - .38 * i + 2.75 * altitude);
    if (y < -121 * scale || y > h + 170 * scale) continue;
    const offset = near ? .12 : .22 * noise(seed + i + 55);
    cloud(c, w * (right ? 1 - offset : offset), y, right ? -scale : scale, night, style === "paper");
  }
}

function planetRim(c: Brush, { w, h, t, seed }: Shot, side: number) {
  c.globalAlpha = ease(.375, .487, t);
  const radius = w * 1.75;
  const y = h * (.55 + .23 * ease(.39, .82, t));
  const cx = w * (.5 - .1 * side);
  const edge = (x: number) => y + radius - Math.sqrt(radius * radius - (x - cx) ** 2);
  const planet = c.createRadialGradient(cx, y + radius, 0, cx, y + radius, radius + 64);
  planet.addColorStop(.78, "#091533");
  planet.addColorStop(.9, "#144384");
  planet.addColorStop((radius - 20) / (radius + 64), "#2aa5cf");
  planet.addColorStop(radius / (radius + 64), "#cfffff");
  planet.addColorStop(1, "#259eee00");
  c.fillStyle = planet;
  c.fillRect(0, y - 64, w, h - y + 64);
  for (let i = 0; i < 44; i++) {
    const x = w * noise(i + seed * 2);
    disc(c, x, edge(x) + 7 + 160 * noise(seed + i), 9 + 67 * noise(3 * i), "#b5faff3e", 2 + i % 5);
  }
  const sunX = w * (.5 - .28 * side);
  const sunY = edge(sunX);
  glow(c, sunX, sunY, 262, "#ff9766eb");
  glow(c, sunX, sunY, 109, "#fffaabff");
  disc(c, sunX, sunY, 135, "#fff8d099", 2);
  disc(c, sunX, sunY, 18, "#fffdf3", 10);
  return edge;
}

// Rings cross behind the upper hemisphere and return across its lit face.
function ringWorld(c: Brush, { w, h, x, t, style }: Shot, side: number) {
  c.save();
  const ringX = w * (.5 + (x === .5 ? .28 : .23) * side);
  const ringY = h * (-.29 + .54 * ease(.42, .8, t));
  c.translate(ringX, ringY);
  c.rotate(side * -.28);
  const scale = h > w ? 1.09 : 1.28;
  c.scale(scale, scale);
  glow(c, 0, 0, 185, "#ffc88846");
  c.strokeStyle = "#f2bbabc9";
  for (const front of [false, true]) {
    for (const r of [142, 153, 164, 197, 204]) {
      c.beginPath();
      c.ellipse(0, 0, r, r / 5.1, 0, 0, PI, !front);
      c.lineWidth = r === 164 ? 12 : 2;
      c.stroke();
    }
    if (front) break;
    disc(c, 0, 0, 99, style === "paper" ? "#fc9b70" : grade(c, -99 * side, 0, 90 * side, -60, "#ffe092", "#e36065", "#3b275e"));
    shape(c, "M-94-29Q4 12 97-24Q3 36-94-29M-85-47Q6-12 90-39Q0-1-85-47M-87 42Q-10 86 86 46Q0 116-87 42", "#fff2c040");
  }
  disc(c, -153 * side, -61 + 20 * sin(6 * t), 12, pearl);
  c.restore();
}

function platform(c: Brush, x: number, y: number, scale: number, t: number) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  // Keep the exhaust trench open below the pad, including in wide miniature shots.
  shape(c, "M-960 34H960V440H-960Z", grade(c, 0, 40, 0, 210, "#21334f", "#0b1028"));
  shape(c, "M-77 34H77L104 230H-104Z", "#0b1028", "#46506a", 4);
  for (const dir of [-1, 1]) {
    c.save();
    c.scale(dir, 1);
    shape(c, "M86 38L194 118L322 39M82 119L196 34L319 116M126 39V145M234 57V173", undefined, "#344761", 8);
    shape(c, "M77 0H268L283 17H960V69H263L210 34H77Z", ink, "#ffa779", 4);
    shape(c, "M142 0V-36H219V0M142-21H219M181 0V-36M244 0V-67", undefined, ink, 5);
    shape(c, "M273 38H958M158 17H254", undefined, "#ffe4b5", 3);
    for (let i = 0; i < 18; i++) {
      c.fillStyle = i % 3 ? gold : "#e27346";
      c.fillRect(253 + i * 40, 49, 24, 5);
    }
    glow(c, 244, -67, 36 + 15 * sin(40 * t), "#ff583d");
    disc(c, 244, -67, 6, "#fff681");
    c.restore();
  }
  c.restore();
}

function pilot(c: Brush, t: number, side: number) {
  c.save();
  c.translate(0, 5 + 2 * sin(t * 29));
  const watching = ease(.63, .83, t);
  c.rotate(.085 * sin(t * 16) - side * .26 * watching);
  shape(c, "M-27 17Q-37 37-22 44H21Q34 38 22 13Z", "#ef7047", ink, 2);
  shape(c, "M-34 0L-30-36Q-28-40-12-23Q1-26 12-23Q29-41 30-36L34-4C48 38-46 39-34 0Z",
    grade(c, -29, -25, 24, 27, "#ffcc69", "#ed7438"), "#743351", 2.5);
  shape(c, "M-28-15L-27-29L-18-21M19-21L27-29L28-16", "#b14b4d");
  shape(c, "M-10-23L-8-16L-5-24L0-25L2-14L6-24L10-23L12-16L15-24Z", "#a94239");
  shape(c, "M-34 7Q-7 9-3-2Q3 4 33 3C27 28-23 32-34 7Z", pearl);
  const blink = 1 - ease(.014, 0, Math.abs(t - .115)) - ease(.016, 0, Math.abs(t - .493));
  for (const eye of [-1, 1]) {
    const x = eye * 14 - 2 + side * 2 * watching;
    disc(c, x, -5 - 2 * watching, 4.4, ink, 1 + blink * (5.4 + watching));
    if (blink > .4) disc(c, x - 1.2, -8 - 2 * watching, 1.6, "white");
    disc(c, x + 6 * eye, 3, 4.2, "#ef7354", 2.4);
  }
  shape(c, "M-28 4L-40 3M-28 8L-38 11M26 1L38-3M27 5L39 6", undefined, pearl, 1.5);
  shape(c, "M-6 2L3 1L-1 6Z", ink);
  shape(c, "M-1 6Q-2 11-7 9M-1 6Q1 11 5 8", undefined, ink, 2);
  // Reach up against the glass just as the star touches the bow.
  c.translate(side * 29, 30 - 36 * ease(.76, .88, t) + 28 * ease(.923, 1, t));
  shape(c, "M-8 31L-10 0C-10-14 10-14 10 0L8 31", "#ffad52", "#803447", 2);
  disc(c, 0, 2, 4.5, "#d85d57", 3);
  for (const x of [-5, 0, 5]) disc(c, x, x ? -3 : -5, 1.7, "#d85d57");
  c.restore();
}

function windowGlass(c: Brush, { t, cat, x }: Shot) {
  c.save();
  c.translate(0, -18);
  disc(c, 0, 3, 63, "#4955748c");
  disc(c, 0, 0, 62, grade(c, -44, -41, 40, 50, "#fff6b6", "#bf6b3d", "#6e3739"));
  disc(c, 0, 0, 55, ink);
  for (let i = 0; i < 12; i++) disc(c, 58 * cos(i * PI / 6), 58 * sin(i * PI / 6), 1.65, pearl);
  disc(c, 0, 0, 50, grade(c, 0, -50, 0, 49, "#091b3d", "#295482", "#71dcd6"));
  c.clip();
  if (cat) pilot(c, t, x >= .5 ? -1 : 1);
  else {
    c.save();
    c.rotate(.6 * ease(.6, .9, t));
    disc(c, 0, 156, 153, "#60e3d6");
    disc(c, 0, 167, 160, "#0c7ca3");
    glint(c, 19, -16, 12, pearl);
    c.restore();
  }
  shape(c, "M-58 10L12-60H-18L-56-19ZM-57 31L33-59H22L-59 22Z", "#efffff35");
  shape(c, "M20 39Q44 20 44-3M-41-14Q-36-31-23-36", undefined, "#deffffa9", 4);
  c.restore();
}

function engine(c: Brush, t: number, burn: number) {
  c.save();
  c.translate(0, 130);
  glow(c, 0, 30, 43 + 73 * burn, "#ffb73d");
  c.scale(1, .068 + burn * (.96 + .04 * cos(109 * t)));
  shape(c, "M-31 0Q-45 72 0 402Q49 111 31 0", grade(c, 0, 0, 0, 402, "#ffdb55", "#ff5e317d", "#f84e4122"));
  shape(c, "M-31 0Q-49 64-16 132L0 278L17 138Q40 97 31 0", "#ffbd43");
  shape(c, "M-29 0L0 228L29 0", "#ffed80");
  shape(c, "M-27 0L0 162L27 0", "#ffffe5");
  shape(c, "M-18 0L0 94L18 0", "#9df7ff");
  for (let i = 0; i < 13; i++) {
    const travel = (noise(i) + t * 6) % 1;
    const x = (i % 2 ? 1 : -1) * (32 + travel * (20 + 45 * noise(i + 19)));
    disc(c, x, 29 + travel * 352, 2 * (1 - travel), "#ffde9f", 4 + 8 * travel);
  }
  c.restore();
}

function ship(c: Brush, s: Shot, burn: number) {
  const { t, color, style } = s;
  const paper = style === "paper";
  engine(c, t, burn);
  shape(c, "M-30 92L-42 133Q0 148 42 133L30 92Z", grade(c, -41, 0, 40, 0, "#558498", ink, "#7a554b"), ink, 2);
  shape(c, "M-39 129Q0 141 39 129", undefined, "#ffaf6d", 4);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    shape(c, "M44 5Q119 43 104 166H90Q77 100 29 100Z", color, ink, 3);
    shape(c, "M66 37Q101 64 103 164H91Q75 103 43 101Z", "#3520445e");
    shape(c, "M79 45Q111 91 103 158", undefined, side < 0 ? pearl : "#a1f4ff", 3);
    c.restore();
  }
  const body = "M0-170C-59-147-109-9-48 103Q0 122 48 103C109-9 59-147 0-170Z";
  const outline = paper ? ink : "#15304a";
  const enamel = paper ? pearl : grade(c, -82, 0, 80, 0, "#ffbf71", "#fff6d3", "#fff8e5", "#97b3d2", "#468caa");
  shape(c, body, enamel, outline, 3);
  shape(c, "M-59-99C-45-135-23-161 0-170C23-161 45-135 59-99Q0-114-59-99", color, outline, 2);
  shape(c, "M-66 58Q0 86 66 58C62 73 56 88 48 103Q0 122-48 103C-56 88-62 73-66 58Z", color, outline, 2);
  shape(c, "M-56-100Q0-114 56-100M-63 61Q0 87 63 61M-48 99Q0 116 48 99", undefined, gold, 4);
  shape(c, "M0-170C53-134 92-7 26 110L48 103C109-9 59-147 0-170", "#2a285352");
  shape(c, "M5-165Q-54-117-68-17Q-69-117 5-165", "#fff9cd95");
  shape(c, "M-18 87L-42 78L-22 89ZM18 87L42 78L22 89Z", pearl);
  glint(c, 0, 90, 13, pearl);
  windowGlass(c, s);
  shape(c, "M-73-27C-65-104-37-147-2-168M-71 2Q-68 33-62 47", undefined, "#fff9c4", 3);
}

// A star skims the nose at engine cut-off. Sample a trailing arc at fixed
// times rather than accumulating particles between calls to drawFlight.
function catchStar(c: Brush, t: number, side: number) {
  if (t < .64) return;
  c.save();
  c.translate(0, -170);
  c.scale(side, 1);
  for (let i = 12; i >= 0; i--) {
    const lead = ease(.865, .64, t - i / 95);
    const x = 685 * lead;
    const y = -160 * sin(PI * lead) + 40 * lead;
    const r = 13 + 37 * ease(.063, 0, Math.abs(t - .865));
    if (i === 0) {
      glow(c, x, y, 4.35 * r, "#ff9f31df");
      glint(c, x, y, r * 2, gold);
      glint(c, x, y, r * 1.33, "white");
    } else disc(c, x, y, 6 - i * .47, pearl);
  }
  if (t > .85) {
    const travel = ease(.85, 1.06, t);
    for (let i = 0; i < 14; i++) {
      const r = travel * (84 + 150 * noise(i));
      glint(c, cos(i * 2.4) * r, sin(i * 2.4) * r, 16 * (1 - travel), i % 2 ? gold : pearl);
    }
  }
  c.restore();
}

export function drawFlight(c: Brush, s: Shot) {
  const { w, h, t } = s;
  const tall = h > w;
  // Pitch toward open sky, keeping the pilot on the chosen third.
  const side = s.x >= .5 ? -1 : 1;
  const liftoff = ease(.11, .36, t);
  const orbit = ease(.24, .49, t);
  const coast = ease(.49, .91, t);
  const burn = ease(.01, .145, t) * (1 - ease(.71, .868, t));
  const start = (tall ? 1.45 : 1.14) * (s.style === "miniature" ? .82 : 1);
  const scale = (start + (tall ? .6 : .33) * ease(.14, .43, t)) * (1 - .48 * coast);
  const x = w * s.x;
  const y = h * (.58 - .12 * liftoff + .095 * coast) - 19 * ease(.87, 1, t);
  const pad = .58 * h + 166 * start + h * ease(.135, .315, t);

  c.save();
  c.lineJoin = "round";
  c.lineCap = "round";
  sky(c, s, side, orbit);
  if (t < .39) ridges(c, s);
  if (t > .44) ringWorld(c, s, side);
  if (t < .6) vapour(c, s, false);
  if (pad < h + 144) platform(c, x, pad, start, t);

  c.save();
  c.translate(x + 1.6 * burn * cos(117 * t), y + 1.6 * burn * sin(103 * t));
  c.rotate(side * coast * .71 + .026 * sin(13 * t) * liftoff);
  c.scale(scale, scale);
  ship(c, s, burn);
  catchStar(c, t, side);
  c.restore();

  if (t > .05 && t < .31) {
    const spread = Math.sqrt(ease(.05, .29, t));
    const lit = s.night ? "#cff8ff" : "#ffe6bc";
    const shadow = s.night ? "#6688ad" : "#d48283";
    for (let i = 0; i < 32; i++) {
      const shade = i >= 16;
      const n = i % 16;
      const radius = (45 + noise(n + 5) * 81) * spread;
      const cx = x + (n % 2 ? 1 : -1) * spread * (108 + n * 37 * spread);
      const cy = pad + radius * ((shade ? .97 : .56) - 1.04 * noise(n + 88));
      disc(c, cx, cy, radius, shade ? shadow : lit);
    }
  }
  if (t < .6) vapour(c, s, true);
  c.restore();
}
