import { box, disc, glint, glow, grade, noise, shape } from "./paint.ts";
import type { Brush, Shot } from "./shot.ts";

export type Place = "forest" | "mountains" | "coast" | "city" | "desert" | "space";
export interface Location extends Shot {
  place: Place;
  snow: boolean;
  rain: boolean;
  sunset: boolean;
  travel: number;
}

const { cos, sin } = Math;
const moon = "#fff7cd";

// Objects keep their world index as they cross the camera in either
// direction. Padded cells enter and leave only outside the shot.
function row(s: Location, depth: number, step: number, draw: (x: number, id: number) => void, pad = step) {
  const offset = s.travel * depth;
  for (let i = Math.floor((offset - pad) / step); i * step < offset + s.w + pad; i++) {
    draw(i * step - offset, i);
  }
}

function tone(s: Location, day: string, sunset: string, night: string, storm = day) {
  return s.night || s.place === "space" || s.aurora ? night : s.sunset ? sunset : s.rain || s.snow ? storm : day;
}

function edge(s: Location) {
  if (s.style === "paper") return "#fff5d1bd";
  if (s.style === "miniature") return "#0f234c87";
}

function lightX(s: Location) {
  return s.w * (s.x < .5 ? .7 : .29) - s.travel * .013;
}

function sky(c: Brush, s: Location) {
  const { w, h, night, stars, aurora, t, place, snow, rain, sunset, seed } = s;
  const space = place === "space";
  const dark = night || space || aurora;
  const cinema = s.style === "cinematic";
  const natural = s.style === "natural";
  const noon = cinema ? ["#042743", "#167690", "#e7dcb0", "#fa9060"]
    : natural ? ["#33577c", "#8cb6c3", "#c8d5d2", "#fcead1"]
    : place === "desert" ? ["#2767a4", "#7cbed5", "#ffebbe", "#ffbf72"]
    : ["#2069af", "#63bfdf", "#c7eee8", "#ffdec3"];
  const tones = space ? ["#060d26", "#16345e", "#346380", "#f3a884"]
    : dark && cinema ? ["#050f23", "#0a2440", "#11627f", "#fbb568"]
    : dark ? ["#07122d", "#153365", "#246089", "#9bd7cf"]
    : sunset && natural ? ["#284766", "#776d7d", "#c9866f", "#f9daaa"]
    : sunset ? ["#343c7b", "#b56189", "#ff915e", "#ffe6a5"]
    : rain || snow ? ["#274873", "#5d89a7", "#aac7d5", "#ffecd5"] : noon;
  // Two-color washes are much cheaper to rasterize on a CPU canvas.
  const slice = h * .22;
  for (let i = 0; i < 3; i++) {
    const a = Math.floor(slice * i), b = Math.ceil(slice * (i + 1));
    box(c, 0, a, w, b - a, 0, grade(c, 0, a, 0, b, tones[i]!, tones[i + 1]!));
  }

  if (stars || dark) {
    const n = space ? 340 : 152;
    for (let i = 0; i < n; i++) {
      const x = (w + 68) * noise(i + seed) - 34 - s.travel * .008;
      const y = h * .54 * noise(78 + i * 1.73);
      const r = 1.14 + .48 * sin(t * 7 + i * 73);
      if (i % 19 || natural) box(c, x, y, r, r, 0, i % 3 ? "#d0f6ff95" : "#ffeacf");
      else glint(c, x, y, 3.4 * r, "#e8fdff");
    }
  }
  if (aurora) {
    const fold = Array.from({ length: 97 }, (_, i) => {
      const u = i / 96 + s.travel * .045 / w;
      return h * (.24 + .06 * sin(10 * u - t * 3) + .015 * cos(26 * u + t * 6));
    });
    c.save();
    for (let i = 0; i < 17; i++) {
      c.beginPath();
      fold.forEach((y, j) => c.lineTo(j * w / 96, y - i * h * .012));
      for (let j = 96; j >= 0; j--) c.lineTo(j * w / 96, fold[j]! - (i + 1.25) * h * .012);
      c.globalAlpha = (.73 - i * .04) ** 2;
      c.fillStyle = i < 2 ? "#b4ffcf" : "#53ebd0";
      c.fill();
    }
    c.restore();
    fold.forEach((y, j) => box(c, j * w / 96, y, 3, -h * (.075 + .1 * noise(j)), 0, "#acffdd22"));
  }

  const x = lightX(s), y = h * (space ? .26 : sunset ? .32 : .205);
  const r = Math.min(w, h) * (space ? .163 : dark ? .054 : sunset ? .09 : .065);
  glow(c, x, y, r * (space ? 1.8 : 4.6), dark ? "#7fefff63" : "#fffabdc9");
  if (space) {
    c.save();
    c.translate(x, y);
    c.rotate(-.33);
    disc(c, 0, 0, r * 1.8, "#ffcd9685", r * .31);
    c.save();
    disc(c, 0, 0, r, grade(c, 0, -r, .4 * r, .7 * r, "#ffefa9", "#fb9575", "#ba5d78", "#3e3469", "#0c2345"));
    c.clip();
    for (let i = 0; i < 18; i++) disc(c, 0, (noise(i) * 2 - 1) * r, r * 1.2, "#efbe993a", 1 + 6 * noise(2 * i));
    glow(c, -r, -r / 2, 1.85 * r, "#fff7c7df");
    c.restore();
    for (const a of [1.37, 1.49, 1.64, 1.8, 1.93]) {
      c.beginPath();
      c.ellipse(0, 0, a * r, a * r * .17, 0, 0, Math.PI);
      c.strokeStyle = "#ffd995bc";
      c.lineWidth = a === 1.64 ? 10 : 2;
      c.stroke();
    }
    c.restore();
    return;
  }
  disc(c, x, y, r, dark ? "#fff6d6" : "#fffacf");
  if (dark) {
    disc(c, x + r * .4, y, r * .29, "#d3d9d89c");
    disc(c, x - .17 * r, y + .57 * r, r * .16, "#e6dfcd");
  }
  // Streaks trailing a cloud are lighter on the sunlit edge.
  row(s, .054, 218, (base, id) => {
    const low = noise(id + 83);
    c.save();
    c.translate(base + 64 * noise(id + seed) - 45 * t, h * (.094 + .31 * low));
    c.scale(.48 + .67 * low, (rain ? 1.14 : .45) + .61 * noise(id + 73));
    shape(c, "M-158 0q23-4 74-7 9-14 36-11Q-42-48-1-39Q41-38 46-17Q82-27 92-9L175 0Z",
      dark ? "#7ab7d427" : rain ? "#243c604d" : sunset ? "#ffc9a77d" : "#fffce6a0", edge(s), 1.5);
    shape(c, "M-128 1Q-51-6 171 0L4 3ZM-66 9L66 8L34 12Z", dark ? "#85c7de49" : "#ffedd498");
    c.restore();
  }, 400);
}

// Sample continuous swells in world space for the dunes and the verge.
function slope(c: Brush, s: Location, depth: number, top: number, amount: number, hue: string) {
  const d = depth * s.travel + s.seed % 1031;
  c.beginPath();
  for (let i = -10; i < s.w + 12; i += 10) {
    const a = (i + d) / (depth < .6 ? 330 : 133);
    c.lineTo(i, s.h * (top + amount * (sin(a) + .6 * cos(a * 1.91 + 9 * depth))));
  }
  c.lineTo(s.w + 12, s.h); c.lineTo(-10, s.h);
  c.fillStyle = hue;
  c.fill();
  const rim = edge(s);
  if (rim) {
    c.strokeStyle = rim;
    c.lineWidth = 2;
    c.stroke();
  }
}

function path(c: Brush, s: Location) {
  const { h, w, place, rain, snow, night, sunset } = s;
  const urban = place === "city", rocky = place === "space", dunes = place === "desert";
  const bright = tone(s, "#fff3c4", "#ffbb7d", "#6298b5", "#c8dee7");
  const shade = tone(s, "#61505f", "#713148", "#0e213b", "#314859");
  const verge = snow ? "#c3e1eb" : urban ? "#152948" : rocky ? "#31315e"
    : dunes ? tone(s, "#b94735", "#a33942", "#593854")
    : place === "coast" ? "#93605a" : tone(s, "#39714e", "#80373c", "#0c3a46", "#366267");
  const surface = snow ? tone(s, "#e4fcff", "#fedaaa", "#54769b", "#e0f5f9")
    : urban || rocky || rain ? tone(s, "#737988", "#994956", "#283453", "#587489")
    : dunes ? tone(s, "#ffbb64", "#ec8153", "#755471")
    : tone(s, "#f1ca89", "#f6925f", "#2a4e6c");
  const y = h * .653;
  box(c, 0, y, w, h * .025, 0, verge);
  box(c, 0, h * .88, w, h * .12 + 1, 0, grade(c, 0, h * .88, 0, h, verge, shade));
  const haze = grade(c, 0, h * .782, 0, h * .896, surface, shade);
  box(c, 0, h * .675, w, h * .21, 0, haze);

  row(s, .9, 59, (x, id) => {
    const r = noise(id + s.seed);
    if (urban) {
      box(c, x + 1, y + 3, 57, 5, 0, "#887990");
      if (id % 3 === 0) box(c, x, h * .838, 92, h * .007, 0, "#ffcc778f");
    } else {
      disc(c, x, y + h * .017, 64, surface, h * (.012 + r * .009));
      disc(c, x - 8, y + h * .013, 39, bright + "87", 2);
      if (r < .72) disc(c, x - 31 + r * 32, y + h * .014, 13 * r + 2, shade, 4 * r + 1);
    }
    if (rain) {
      const lit = id % 3 === 0 ? "#d2f6ff" : "#fec683";
      box(c, x, y, 4 + r * 21, h * .23, 0, grade(c, 0, y, 0, h * .87, lit + "6b", lit + "00"));
    }
  }, 100);

  // A sparse carpet of brush strokes keeps the contact shadow readable.
  row(s, 1, 23, (x, id) => {
    for (let j = 0; j < 3; j++) {
      const key = id * 3 + j + s.seed;
      const y = h * (.694 + .175 * noise(key));
      const r = noise(key * .3);
      disc(c, x + j * 11, y, 2 + 36 * r ** 3, j ? shade + "48" : bright + "56", rain ? 2.7 : 1.6);
    }
  }, 70);
  if (rocky) {
    row(s, 1.09, 169, (x, i) => {
      const rx = 12 + noise(i + s.seed) * 39;
      disc(c, x, h * .861, rx, "#d3aac490", rx * .21);
      disc(c, x - 2, h * .861, rx * .97, "#252041", rx * .16);
    });
  }
  if (night || sunset || rain || rocky) {
    glow(c, lightX(s), h * .73, w * .45, night || rocky ? "#8cf8f73d" : "#fff5a264", h * .22);
  }
}

export function drawLandscape(c: Brush, s: Location) {
  c.save();
  sky(c, s);
  switch (s.place) {
    case "city": skyline(c, s); break;
    case "coast": coast(c, s); break;
    case "desert": canyon(c, s); break;
    case "mountains": case "forest": case "space": highlands(c, s); break;
  }
  path(c, s);
  c.restore();
}

export function foreground(c: Brush, s: Location) {
  const { h, place, t, snow } = s;
  c.save();
  const color = tone(s, "#153b44", "#392337", "#071628", "#173041");
  const flora = place === "forest" || place === "mountains";
  const sand = place === "coast" || place === "desert";
  const light = snow ? "#bee1fd" : sand ? "#9a6251" : tone(s, "#366951", "#853544", "#193256", "#285158");
  if (place !== "city") {
    slope(c, s, 1.16, .892, .018, light);
    slope(c, s, 1.25, .917, .024, color);
    row(s, 1.38, 118, (x, id) => {
      const n = noise(id + s.seed + 413);
      const spot = noise(id * 7 + 216);
      c.save();
      c.translate(x + n * 66, h * (.936 + spot * .043));
      c.scale((n < .43 ? -1 : 1) * (.56 + spot), (.51 + n * .79) * h / 780);
      if ((flora && n > .19) || (sand && n > .8)) {
        c.rotate(.13 * sin(id + 4 * t));
        shape(c, "M-12 4Q-32-22-54-23Q-22-27-9-11L-33-44Q-8-31 0-9Q-7-39 13-62L7-14Q29-47 46-35L10-5L40-17L14 3Z", light);
        shape(c, "M-42 0L-62-24Q-24-28-5-3Q-10-28-3-40Q2-33 7-8Q23-20 46-21Q26-8 25 9Z", color);
        if (n > .73 && !snow) {
          disc(c, 25, -23, 6, "#ea7549", 8);
          disc(c, 18, -24, 6, "#ffc45b", 4);
        }
      } else {
        shape(c, "M-50 0L-24-28L19-34L48-4Z", light);
        shape(c, "M-50 1L-35-12L-4-19L19-34L48-4Z", color);
      }
      c.restore();
    }, 196);
  } else {
    box(c, 0, h * .91, s.w, h * .1, 0, color);
    row(s, 1.32, 143, x => {
      box(c, x + 3, h * .892, 141, h * .035, 0, "#292c4a");
      box(c, x + 3, h * .892, 141, 3, 0, "#dcab8c94");
    }, 157);
  }
  c.restore();
}

function highlands(c: Brush, s: Location) {
  const { w, h, seed, place, snow, t } = s;
  const forest = place === "forest", rock = place === "space";
  const ridge = tone(s, "#517b94", "#ad5763", "#2c4a72", "#4c7292");
  const sun = tone(s, "#97bad1", "#f5a36b", "#6698ab", "#87b0c0");
  const glacier = tone(s, "#fffeec", "#ffd2a3", "#bfe1ec");
  const shade = tone(s, "#416572", "#643d5d", "#182444");
  for (const near of [false, true]) {
    const size = near ? 330 : 204;
    row(s, near ? .146 : .07, size, (base, i) => {
      const n = noise(seed + i + size);
      const y = h * ((near ? .22 : .294) + n * .166) * (forest || rock ? .69 : 1);
      c.save();
      c.translate(base + (n + .37) * 112, h * .668);
      c.scale(size / 174, y / 148);
      shape(c, "M-200 0L-125-61L-109-60L-52-114L-39-111L0-148L27-117L41-113L89-65L110-77L215 0Z", near ? shade : ridge, edge(s), 1.4);
      shape(c, "M-200 0L-125-61L-109-60L-52-114L-39-111L0-148L-19-102L-13-87L-67-6Z M110-77L89-65L70-72L22-9Z", near ? ridge : sun);
      if (!rock) {
        shape(c, "M-76-91L-52-114L-39-111L0-148L27-117L41-113L64-88L25-104L37-89L-3-120L-26-97L-24-105L-41-96L-56-106Z", glacier);
        shape(c, "M0-148L27-117L41-113L64-88L25-104L37-89L-3-120L9-114Z", sun);
        shape(c, "M-20-102L-78-25L-40-63L-62-15L-13-87Z", glacier + "65");
      } else shape(c, "M-125-61L-109-60L-136-36L-167-28Z M0-148L-19-102L-39-75Z", "#f4aec0");
      c.restore();
    }, size * 2.15);
  }
  box(c, 0, h * .42, w, h * .25, 0, grade(c, 0, h * .42, 0, h * .66, sun + "00", sun));
  if (rock) return;

  const bark = tone(s, "#1a4346", "#502839", "#0b1b3c", "#244157");
  const bough = tone(s, "#2b7162", "#923f4d", "#174561", "#41637d");
  const leaves = tone(s, "#93c678", "#ee884c", "#418594", "#87b5bf");
  const pine = new Path2D("M-36 0L-19-29L-28-26L-12-53L-20-50L-8-75L-12-72L0-100L11-75L7-77L20-49L12-53L29-26L21-30L39 0Z");
  const needles = new Path2D("M-36 0L-19-29L-28-26L-12-53L-20-50L-8-75L-12-72L0-100L-2-67L-4-71L-9-56L0-59L-16-35L-4-40Z");
  for (const close of [false, true]) {
    row(s, close ? .38 : .23, close ? 65 : 24, (base, i) => {
      const n = noise(seed + i + (close ? 48 : 0));
      const y = h * ((close ? .08 : .06) + .11 * n + .028 * sin(i * .41)) * (forest ? 1.6 : .96);
      c.save();
      c.translate(base + n * 18, h * .672);
      c.scale((close ? 1.12 : .59) * (.8 + n * .69), y / 100);
      c.fillStyle = close ? bark : bough;
      c.fill(pine);
      const rim = edge(s);
      if (close && rim) {
        c.strokeStyle = rim;
        c.lineWidth = 1.2;
        c.stroke(pine);
      }
      if (close || snow) {
        c.fillStyle = snow ? glacier : bough;
        c.fill(needles);
      }
      c.restore();
    }, 100);
  }
  if (!forest) return;
  row(s, .6, 206, (x, id) => {
    const n = noise(seed + id * 3);
    c.save();
    c.translate(x + 50 * n, h * .67);
    c.scale(.67 + n, h / 730);
    shape(c, "M-53 0L-19-28L-12-291L-51-335L-13-310L-4-552H17L12-373L52-409L11-350L18-38L46-15L67-5H22L29 0Z", bark);
    shape(c, "M-19-28L-12-291L-51-335L-13-310L-4-552H2L-7-298L-4-337L-12-121L-3-82L-8-87L-6-38L-24-13Z", bough);
    // Scalloped crowns follow the tree, with a narrow strip of transmitted light.
    const canopy = "M-173-550H177V-421Q159-386 117-407Q105-381 74-388Q48-354 10-383Q-17-377-25-405Q-65-378-94-413Q-156-383-173-423Z";
    c.translate(-5, 59 * n);
    shape(c, canopy, leaves);
    c.translate(0, -7);
    shape(c, canopy, bough);
    c.translate(-47, -22);
    shape(c, canopy, bark, edge(s), 1.5);
    c.restore();
  }, 410);
  row(s, .223, 220, (base, i) => {
    const x = base + noise(seed + 11 * i) * 158;
    const spread = 9 + 70 * noise(i + 54);
    const y = h * .68;
    const paint = grade(c, 0, 0, 0, y, "#ffefbe30", "#ffefbe03");
    shape(c, `M${x} 0l${spread} 0 220 ${y}h${-spread * 2}Z`, paint);
  }, 470);
  if (s.style === "natural" && !s.night) return;
  for (let j = 0; j < 31; j++) {
    const x = noise(seed + j * 7) * (w + 260) - 130 - s.travel * .116 + 11 * cos(t * 7 + j);
    const y = h * (.28 + .33 * noise(j * 3)) + 12 * sin(j + t * 5);
    const r = 1.3 + .8 * sin(j * 15 + 7 * t);
    disc(c, x, y, r, moon);
    if (j % 5 === 0) glow(c, x, y, 18, "#ffe56d8b");
  }
}

function water(c: Brush, s: Location, top: number) {
  const { w, h, t } = s;
  const y = top * h, level = h * .66 - y;
  const lit = tone(s, "#a6f0e5", "#ffbf74", "#4694ab", "#9ebdd2");
  const navy = tone(s, "#12648a", "#824969", "#10234b", "#456187");
  box(c, 0, y, w, level, 0, grade(c, 0, y, 0, y + level, lit, navy, navy));
  const sun = lightX(s);
  for (let i = 0; i < 255; i++) {
    const n = noise(i * .5 + 129);
    const flare = i < 69;
    const x = (noise(i + s.seed) - .5) * (flare ? 49 + 236 * n : w + 270) + (flare ? sun : w / 2 - s.travel * .08);
    const v = t * 9 + i;
    const r = (.1 + n) * (9 + 12 * sin(i * 4 + t * 7) ** 2);
    disc(c, x + sin(v) * 9, y + n * level, r, flare ? "#ffeab7c5" : "#bdfbff65", .65 + 1.45 * n);
  }
}

function coast(c: Brush, s: Location) {
  const { h, w } = s;
  const far = tone(s, "#5488a2", "#a45568", "#25517a", "#60788f");
  const cliff = tone(s, "#245d68", "#602b48", "#102647", "#314461");
  row(s, .084, 383, (x, id) => {
    c.save();
    c.translate(x, h * .45);
    c.scale(1, (.32 + .86 * noise(id + 21)) * h / 920);
    shape(c, "M-320 0Q-187-69-122-41Q-54-104-3-88Q72-91 97-61Q193-50 235 0Z", far);
    c.restore();
  }, 352);
  water(c, s, .447);
  // Each promontory bears its own beacon, beyond the foaming shoreline.
  row(s, .11, 1410, base => {
    c.save();
    c.translate(base + w * .82, h * .556);
    c.scale(.94, .45 + h / 2630);
    shape(c, "M-221 0L-102-28L-85-53L40-72L62-53L130-32L164-9L247 0Z", cliff, edge(s), 1.4);
    shape(c, "M-102-28L-85-53L40-72L62-53L-58-49L-76-32Z", far);
    shape(c, "M-29-64L-15-166H15L29-64Z", "#ffe7b3", edge(s), 2);
    shape(c, "M-29-64L-17-97H22L19-126L-21-103L-26-83L19-106L14-139L-18-121L-15-163H15L29-64Z", "#d95941");
    shape(c, "M5-165H15L29-64H15Z", "#30375e6b");
    shape(c, "M-24-158H24V-165H17V-186H24L0-201L-24-186H-17V-165H-24Z M-4-115H3V-104H-4Z", cliff);
    box(c, -13, -184, 26, 16, 0, moon);
    box(c, -3, -148, 6, 11, 0, cliff);
    box(c, -4, -83, 9, 20, 0, cliff);
    if (s.night || s.rain || s.sunset) {
      c.save();
      c.translate(0, -176);
      c.scale(cos(s.t * 7.5), 1);
      const beam = grade(c, 0, 0, 295, 0, "#ffeda880", "#ffeda800");
      shape(c, "M0-4L295-66V43L0 4Z", beam);
      c.restore();
    }
    glow(c, 0, -176, 39, "#ffed89cf");
    shape(c, "M-205-1Q-118 7 224 0L11 6Z", "#f9ffed");
    c.restore();
  }, 1410);
  for (let j = 0; j < 3; j++) {
    c.beginPath();
    for (let x = -10; x < w + 12; x += 10) {
      c.lineTo(x, h * (.608 + .018 * j) + 3 * sin((x + s.travel * .44) / 31 + j + s.t * 6));
    }
    c.lineTo(w + 10, h * .657);
    c.lineTo(-10, h * .657);
    c.fillStyle = j === 2 ? "#fff8dfba" : "#93d9d399";
    c.fill();
  }
}

function skyline(c: Brush, s: Location) {
  const { h, w, seed } = s;
  const glass = tone(s, "#497ca4", "#965777", "#273963", "#445c80");
  const shade = tone(s, "#2c5278", "#542e56", "#121934", "#233b60");
  const ray = tone(s, "#a8f5eb", "#ffbe68", "#ffad61", "#ffcb7e");
  const horizon = .585 * h;
  for (const near of [false, true]) {
    const step = near ? 89 : 39;
    row(s, near ? .27 : .13, step, (x, id) => {
      const key = id + seed + (near ? 92 : 0);
      const n = noise(key), height = h * (near ? .084 + .247 * n : .19 + .239 * n);
      const y = horizon - height;
      const face = near ? id % 4 ? shade : "#232e52" : glass;
      const lit = near ? glass : ray + "6f";
      box(c, x, y, step + 1, height, 0, face);
      box(c, x, y, step * .23, height, 0, lit);
      if (s.style === "paper" && near) box(c, x, y, 2, height, 0, "#fff3c4bb");
      box(c, x + 4, y - 11, step * .53, 12, 0, face);
      if (near && n > .74 && id % 2) {
        // A stepped crown picks up the last light above the river.
        for (let k = 0; k < 4; k++) {
          const left = x + k * 9 + 6;
          box(c, left, y - k * 14 - 13, step - k * 18 - 12, 15, 0, face);
          box(c, left, y - k * 14 - 13, step - k * 18 - 12, 2, 0, ray);
        }
      } else if (n > .63) {
        box(c, x + step * .25, y - 24, step * .5, 24, 0, face);
        box(c, x + step * .5, y - 59, 2.5, 44, 0, face);
        disc(c, x + step * .5, y - 59, 2.5, "#ff6a5e");
        box(c, x + step * .22, y - 18, step * .56, 2, 0, ray);
      }
      if (near) {
        const columns = id % 4 ? 5 : 2;
        for (let j = 0; j < columns; j++) for (let floor = 0; floor < (height - 21) / 17; floor++) {
          const local = noise(key * 91 + floor * 5 + j);
          box(c, x + 24 + j * 60 / columns, y + 11 + floor * 17, 60 / columns - 4, 9, 0, local < .27 ? ray : local < .6 ? glass : "#88bef97a");
        }
        if (id % 3 === 0) {
          const lamp = id % 2 ? "#fa7581" : "#8fffe2";
          box(c, x + 8, y + 8, 10, 52, 2, lamp);
          glow(c, x + 13, y + 36, 30, lamp + "64", 69);
        }
      }
    }, 107);
    c.fillStyle = grade(c, 0, h * .2, 0, horizon, "#a1cee900", near ? "#dae6f626" : "#ffecd49c");
    c.fillRect(0, h * .2, w, horizon - h * .2);
  }
  water(c, s, .581);
  box(c, 0, h * .606, w, 5, 0, "#17233a");
  row(s, .71, 85, (x, id) => {
    box(c, x, h * .606, 5, h * .05, 0, "#17233a");
    if (id % 5) return;
    const y = h * .654;
    box(c, x, y - 184, 7, 184, 0, "#112440");
    box(c, x - 23, y - 193, 53, 10, 5, shade);
    box(c, x - 17, y - 183, 41, 6, 3, moon);
    glow(c, x + 3, y - 176, 65, "#ffd284a9");
  });
}

function canyon(c: Brush, s: Location) {
  const { h } = s;
  const far = tone(s, "#c46d50", "#bd5552", "#58476c");
  const rock = tone(s, "#9e3a37", "#80324a", "#31294c");
  const light = tone(s, "#ffb359", "#ff995e", "#be8092");
  const side = tone(s, "#cc513c", "#b03e43", "#623c68");
  row(s, .1, 229, (x, id) => {
    disc(c, x, h * .57, 228, far, (noise(id) + .5) * h * .139);
  });
  row(s, .2, 350, (x, id) => {
    c.save();
    c.translate(x + 96, h * .605);
    c.scale(.54 + noise(s.seed + id + 8) * .91, (.4 + .88 * noise(id + s.seed)) * h / 740);
    shape(c, "M-234 0L-135-62L-92-77L-77-136L-57-144L-51-200L26-206L34-183L39-120L49-116L58-96L112-81L140-31L207 0Z", rock, edge(s), 2);
    shape(c, "M-234 0L-135-62L-92-77L-77-136L-57-144L-51-200L-4-203L-16-162L-14-105L-42-79L-106-30Z", side);
    shape(c, "M-57-144L-51-200L26-206L-20-196L-29-161L-30-190L-43-186L-47-135L-68-127L-77-101L-77-136Z M-135-62L-92-77L-62-77Z", light);
    shape(c, "M-25-112L-22-160L17-165L32-114Z M38-96L31-76L115-55L112-81Z", side);
    c.restore();
  }, 523);
  slope(c, s, .28, .536, .016, light);
  slope(c, s, .32, .542, .017, side);
  slope(c, s, .4, .59, .023, rock);
  slope(c, s, .47, .618, .018, side);
  row(s, .65, 366, (x, id) => {
    c.save();
    c.translate(x + 148 * noise(id + s.seed), .666 * h);
    const n = noise(id + s.seed - 3);
    c.scale(.59 + .54 * noise(id), h / 980 * (.24 + .87 * n));
    if (n > .42) {
      if (noise(id) > .5) c.scale(-1, 1);
      shape(c, "M-10 0V-53Q-51-49-52-82V-115Q-43-129-35-115V-86Q-35-68-10-71V-144Q0-162 11-144V-101Q37-97 34-116V-130Q43-145 53-130V-115Q54-80 11-81V0Z", "#163945");
      shape(c, "M-5 0L-9-139L-5-144L-3-61Z M-49-84V-114Q-48-118-45-115Z", "#82b297");
    } else {
      for (let j = 0; j < 8; j++) {
        const angle = (j - 3.5) * .31;
        c.rotate(angle);
        disc(c, 0, -31, 10, j % 2 ? "#337468" : "#1a4843", 45 + noise(j + id) * 44);
        c.rotate(-angle);
      }
    }
    shape(c, "M-73 0L-54-23L-30-28L-23-11L-11-17L11 0Z", rock);
    c.restore();
  });
}
