import type { BotId, Zone } from "../bots.ts";

/**
 * Two floor plans of the same office: one for wide screens, one for phones held upright.
 * x runs right, y runs toward the viewer. A piece of furniture stands on the y of its front edge.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  depth: number;
}

export interface Plan {
  id: "wide" | "tall";
  width: number;
  height: number;
  /** Height of the back wall. The floor starts below it. */
  wall: number;
  /** Scale of furniture and figures. */
  furniture: number;
  figure: number;
  /** Walking speed, in plan units per second. */
  speed: number;
  desks: Record<BotId, Point>;
  table: Point & { width: number; depth: number };
  board: { x: number; y: number; width: number; height: number };
  windows: { x: number; y: number; width: number; height: number; panes: number };
  counter: Point & { width: number };
  rack: Point;
  plants: Point[];
  spots: Record<Exclude<Zone, "desk">, Record<BotId, Point>>;
}

export const DESK = { width: 132, depth: 44, height: 34 };
/** How far behind the front edge of a desk its chair stands. Far enough that the desk never hides a face. */
export const SEAT = 58;
export const COUNTER_DEPTH = 34;
export const RACK = { width: 50, depth: 30, height: 112 };

export const WIDE: Plan = {
  id: "wide",
  width: 1240,
  height: 704,
  wall: 156,
  furniture: 1.26,
  figure: 1.5,
  speed: 170,
  desks: {
    muse: { x: 196, y: 424 },
    grokbot: { x: 1040, y: 424 },
    claude: { x: 196, y: 656 },
    dot: { x: 1040, y: 656 },
  },
  table: { x: 618, y: 530, width: 316, depth: 104 },
  board: { x: 22, y: 36, width: 146, height: 98 },
  windows: { x: 192, y: 10, width: 842, height: 132, panes: 5 },
  counter: { x: 962, y: 204, width: 196 },
  rack: { x: 1136, y: 204 },
  plants: [
    { x: 418, y: 200 },
    { x: 1196, y: 536 },
  ],
  spots: {
    table: { claude: { x: 546, y: 416 }, grokbot: { x: 690, y: 416 }, dot: { x: 410, y: 496 }, muse: { x: 826, y: 496 } },
    board: { dot: { x: 126, y: 234 }, claude: { x: 224, y: 224 }, muse: { x: 314, y: 249 }, grokbot: { x: 426, y: 257 } },
    nook: { muse: { x: 850, y: 298 }, claude: { x: 948, y: 294 }, dot: { x: 1040, y: 296 }, grokbot: { x: 1130, y: 300 } },
  },
};

export const TALL: Plan = {
  id: "tall",
  width: 390,
  height: 672,
  wall: 108,
  furniture: 0.82,
  figure: 0.95,
  speed: 86,
  desks: {
    muse: { x: 74, y: 304 },
    grokbot: { x: 316, y: 304 },
    claude: { x: 74, y: 624 },
    dot: { x: 316, y: 624 },
  },
  table: { x: 195, y: 466, width: 172, depth: 64 },
  board: { x: 138, y: 18, width: 116, height: 68 },
  windows: { x: 14, y: 7, width: 362, height: 90, panes: 3 },
  counter: { x: 304, y: 140, width: 72 },
  rack: { x: 360, y: 140 },
  plants: [{ x: 22, y: 416 }],
  spots: {
    table: { claude: { x: 156, y: 395 }, grokbot: { x: 236, y: 395 }, dot: { x: 80, y: 450 }, muse: { x: 310, y: 450 } },
    board: { dot: { x: 150, y: 160 }, claude: { x: 186, y: 170 }, muse: { x: 222, y: 160 }, grokbot: { x: 254, y: 170 } },
    nook: { muse: { x: 276, y: 180 }, claude: { x: 306, y: 190 }, dot: { x: 336, y: 180 }, grokbot: { x: 360, y: 188 } },
  },
};

/** Keep the whole room in view as Safari's address bar opens and closes.
 * The desks keep their size while the aisles absorb the height change. */
export function portraitPlan(height: number): Plan {
  const h = Math.round(Math.min(752, Math.max(480, height)));
  const wall = Math.round(0.14 * h + 26);
  const f = Math.min(.96, h / 632);
  const y = Math.round(h * .45 + 18);
  const front = h - 26;
  const table = { x: 195, y: Math.round(h * .704), width: 157, depth: 59 * f };
  const counterFront = wall + 31 + 57 * (f + .12);
  return {
    ...TALL, height: h, wall, furniture: .88 * f + .075, figure: f + .12, speed: h / 5.25,
    desks: { muse: { x: 76, y }, grokbot: { x: 314, y }, claude: { x: 76, y: front }, dot: { x: 314, y: front } },
    windows: { x: 12, y: 7, width: 366, height: wall - 17, panes: 3 },
    board: { x: 9, y: wall - 25, width: 68, height: 45 },
    counter: { x: 318, y: wall + 41, width: 64 },
    rack: { x: 368, y: wall + 41 },
    plants: [{ x: 23, y: table.y - 12 }, { x: 368, y: table.y + 25 }],
    table,
    spots: {
      // Keep even the rightmost speaker's face clear of the equipment shelf,
      // whose left edge sits at x=202. Stagger the crew across the board.
      board: { dot: { x: 32, y: wall + 53 }, muse: { x: 79, y: wall + 40 }, claude: { x: 126, y: wall + 55 }, grokbot: { x: 174, y: wall + 40 } },
      nook: { muse: { x: 177, y: counterFront }, claude: { x: 231, y: counterFront }, dot: { x: 284, y: counterFront }, grokbot: { x: 341, y: counterFront } },
      table: {
        claude: { x: 151, y: table.y - table.depth - 9 },
        grokbot: { x: 239, y: table.y - table.depth - 9 },
        dot: { x: 302, y: table.y - 8 }, muse: { x: 88, y: table.y - 8 },
      },
    },
  };
}

/** Where a bot stands or sits when it is in a zone. */
export function spotFor(plan: Plan, bot: BotId, zone: Zone): Point {
  if (zone !== "desk") return plan.spots[zone][bot];
  const desk = plan.desks[bot];
  return { x: desk.x, y: desk.y - SEAT * plan.furniture };
}

/** Floor space taken by furniture. */
export function footprints(plan: Plan): Box[] {
  const f = plan.furniture;
  const box = (at: Point, width: number, depth: number): Box => ({ x: at.x - width / 2, y: at.y - depth, width, depth });
  return [
    ...Object.values(plan.desks).map((desk) => box(desk, DESK.width * f, DESK.depth * f)),
    box(plan.table, plan.table.width, plan.table.depth),
    box(plan.counter, plan.counter.width, COUNTER_DEPTH * f),
    box(plan.rack, RACK.width * f, RACK.depth * f),
    ...plan.plants.map((plant) => box(plant, 26 * f, 14 * f)),
  ];
}
