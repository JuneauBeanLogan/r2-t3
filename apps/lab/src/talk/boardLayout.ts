import type { Board } from "./whiteboard.ts";

/**
 * Places the whiteboard's nodes and arrows. Sizes are fixed, so nothing has to be measured while someone types.
 * Phones get one column with each owner beside their step. Wider boards run left to right with owners underneath.
 */

export interface Spot {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Arrow {
  id: string;
  path: string;
  /** Where the arrowhead goes and which way it points, in degrees. */
  tip: { x: number; y: number; angle: number };
  /** flow: from one step to the next. owner: from a step to the bot that has it. */
  kind: "flow" | "owner";
  on: boolean;
}

export interface Drawing {
  shape: "tall" | "wide";
  height: number;
  /** Only while there is no plan yet. */
  waiting: Spot | null;
  goal: Spot | null;
  jobs: Spot[];
  owners: Spot[];
  outcome: Spot | null;
  arrows: Arrow[];
}

const WIDE_FROM = 620;
const OWNER_HEIGHT = 44;

export function layOut(board: Board, width: number): Drawing {
  if (board.jobs.length === 0) {
    const pad = width < WIDE_FROM ? 14 : 20;
    const waiting = { x: pad, y: pad, width: Math.min(width - 2 * pad, 440), height: 66 };
    return { shape: width < WIDE_FROM ? "tall" : "wide", height: 66 + 2 * pad, waiting, goal: null, jobs: [], owners: [], outcome: null, arrows: [] };
  }
  return width < WIDE_FROM ? tall(board, width) : wide(board, width);
}

function tall(board: Board, width: number): Drawing {
  const pad = 12;
  const inner = width - 2 * pad;
  const drop = 18;
  const owner = { width: 104, gap: 24 };
  const jobWidth = inner - owner.width - owner.gap;
  const jobHeight = 72;
  const endHeight = 66;
  // The small lights along the tall chart sit 10px in from each step's left edge.
  const spine = pad + 10;

  const goal = { x: pad, y: pad, width: inner, height: endHeight };
  const jobs = board.jobs.map((_, index) => ({
    x: pad,
    y: pad + endHeight + drop + index * (jobHeight + drop),
    width: jobWidth,
    height: jobHeight,
  }));
  const owners = jobs.map((job) => ({
    x: width - pad - owner.width,
    y: job.y + (jobHeight - OWNER_HEIGHT) / 2,
    width: owner.width,
    height: OWNER_HEIGHT,
  }));
  const outcome = { x: pad, y: jobs.at(-1)!.y + jobHeight + drop, width: inner, height: endHeight };

  const chain = [goal, ...jobs, outcome];
  const arrows = [
    ...chain.slice(1).map((to, index): Arrow => {
      const from = chain[index]!;
      const start = from.y + from.height / 2 + 14;
      const end = to.y + to.height / 2 - 14;
      return {
        id: flowId(board, index),
        path: `M${spine} ${start}V${end}`,
        tip: { x: spine, y: end, angle: 90 },
        kind: "flow",
        on: flowOn(board, index),
      };
    }),
    ...jobs.map((job, index): Arrow => {
      const y = job.y + jobHeight / 2;
      const end = owners[index]!.x - 2;
      return {
        id: `owner-${index}`,
        path: `M${job.x + job.width + 1} ${y}H${end}`,
        tip: { x: end, y, angle: 0 },
        kind: "owner",
        on: board.jobs[index]!.on,
      };
    }),
  ];
  return { shape: "tall", height: outcome.y + endHeight + pad, waiting: null, goal, jobs, owners, outcome, arrows };
}

function wide(board: Board, width: number): Drawing {
  const pad = 20;
  const inner = width - 2 * pad;
  const gap = 36;
  const nodeHeight = 78;
  const drop = 22;
  const rowHeight = nodeHeight + drop + OWNER_HEIGHT;
  const rowGap = 34;
  const perRow = Math.max(2, Math.floor((inner + gap) / (170 + gap)));
  // The same width however many steps there are, so nodes hold still while more arrive.
  const nodeWidth = Math.min(220, Math.floor((inner - (perRow - 1) * gap) / perRow));
  const ownerWidth = 112;

  const chain = Array.from({ length: board.jobs.length + 2 }, (_, index): Spot => ({
    x: pad + (index % perRow) * (nodeWidth + gap),
    y: pad + Math.floor(index / perRow) * (rowHeight + rowGap),
    width: nodeWidth,
    height: nodeHeight,
  }));
  const jobs = chain.slice(1, -1);
  const owners = jobs.map((job) => ({
    x: job.x + (nodeWidth - ownerWidth) / 2,
    y: job.y + nodeHeight + drop,
    width: ownerWidth,
    height: OWNER_HEIGHT,
  }));
  const outcome = chain.at(-1)!;

  const arrows = [
    ...chain.slice(1).map((to, index): Arrow => {
      const from = chain[index]!;
      const start = from.x + from.width + 1;
      const end = to.x - 2;
      const y = from.y + nodeHeight / 2;
      const endY = to.y + nodeHeight / 2;
      return {
        id: flowId(board, index),
        path: from.y === to.y ? `M${start} ${y}H${end}` : wrap(start, y, end, endY, from.y + rowHeight + rowGap / 2),
        tip: { x: end, y: endY, angle: 0 },
        kind: "flow",
        on: flowOn(board, index),
      };
    }),
    ...jobs.map((job, index): Arrow => {
      const x = job.x + nodeWidth / 2;
      const end = job.y + nodeHeight + drop - 2;
      return {
        id: `owner-${index}`,
        path: `M${x} ${job.y + nodeHeight + 1}V${end}`,
        tip: { x, y: end, angle: 90 },
        kind: "owner",
        on: board.jobs[index]!.on,
      };
    }),
  ];

  const lastRow = Math.floor((chain.length - 1) / perRow);
  // An outcome alone on the last row has no owner under it.
  const lastHeight = lastRow > 0 && (chain.length - 1) % perRow === 0 ? nodeHeight : rowHeight;
  return {
    shape: "wide",
    height: pad + lastRow * (rowHeight + rowGap) + lastHeight + pad,
    waiting: null,
    goal: chain[0]!,
    jobs,
    owners,
    outcome,
    arrows,
  };
}

/** From the end of one row to the start of the next, through the space between them, with rounded corners. */
function wrap(x1: number, y1: number, x2: number, y2: number, between: number): string {
  const out = 13;
  const r = 7;
  const right = x1 + out;
  const left = x2 - out + 3;
  return [
    `M${x1} ${y1}H${right - r}`,
    `Q${right} ${y1} ${right} ${y1 + r}V${between - r}`,
    `Q${right} ${between} ${right - r} ${between}H${left + r}`,
    `Q${left} ${between} ${left} ${between + r}V${y2 - r}`,
    `Q${left} ${y2} ${left + r} ${y2}H${x2}`,
  ].join("");
}

/** The arrow into the outcome keeps its name as steps are added, so only new arrows draw themselves in. */
function flowId(board: Board, index: number): string {
  return index === board.jobs.length ? "flow-outcome" : `flow-${index}`;
}

function flowOn(board: Board, index: number): boolean {
  const from = index === 0 ? board.goalOn : board.jobs[index - 1]!.on;
  const to = index === board.jobs.length ? board.outcomeOn : board.jobs[index]!.on;
  return from && to;
}
