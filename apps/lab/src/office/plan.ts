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
  board: { x: 466, y: 20, width: 304, height: 104 },
  windows: { x: 60, y: 24, width: 318, height: 100, panes: 3 },
  counter: { x: 962, y: 204, width: 196 },
  rack: { x: 1136, y: 204 },
  plants: [
    { x: 418, y: 200 },
    { x: 1196, y: 536 },
  ],
  spots: {
    table: { claude: { x: 546, y: 416 }, grokbot: { x: 690, y: 416 }, dot: { x: 410, y: 496 }, muse: { x: 826, y: 496 } },
    board: { dot: { x: 522, y: 236 }, claude: { x: 602, y: 246 }, muse: { x: 682, y: 236 }, grokbot: { x: 762, y: 246 } },
    nook: { muse: { x: 868, y: 260 }, claude: { x: 954, y: 268 }, dot: { x: 1040, y: 260 }, grokbot: { x: 1136, y: 266 } },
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
  windows: { x: 16, y: 18, width: 98, height: 66, panes: 2 },
  counter: { x: 304, y: 140, width: 72 },
  rack: { x: 360, y: 140 },
  plants: [{ x: 22, y: 416 }],
  spots: {
    table: { claude: { x: 156, y: 395 }, grokbot: { x: 236, y: 395 }, dot: { x: 80, y: 450 }, muse: { x: 310, y: 450 } },
    board: { dot: { x: 150, y: 160 }, claude: { x: 186, y: 170 }, muse: { x: 222, y: 160 }, grokbot: { x: 254, y: 170 } },
    nook: { muse: { x: 276, y: 180 }, claude: { x: 306, y: 190 }, dot: { x: 336, y: 180 }, grokbot: { x: 360, y: 188 } },
  },
};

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
