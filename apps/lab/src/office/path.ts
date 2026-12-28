import { footprints, type Plan, type Point } from "./plan.ts";

/** Finds a walk from one spot to another that goes around the furniture. */

interface Grid {
  cell: number;
  columns: number;
  rows: number;
  open: boolean[];
}

const grids = new WeakMap<Plan, Grid>();

function gridFor(plan: Plan): Grid {
  const known = grids.get(plan);
  if (known) return known;
  const cell = plan.width > 600 ? 15 : 7;
  const columns = Math.ceil(plan.width / cell);
  const rows = Math.ceil(plan.height / cell);
  const sideRoom = 15 * plan.figure;
  const footRoom = 3 * plan.figure;
  const blocked = footprints(plan);
  const open = Array.from({ length: columns * rows }, (_, index) => {
    const x = ((index % columns) + 0.5) * cell;
    const y = (Math.floor(index / columns) + 0.5) * cell;
    if (x < sideRoom || x > plan.width - sideRoom) return false;
    if (y < plan.wall + 26 * plan.figure || y > plan.height - 12 * plan.figure) return false;
    return !blocked.some(
      (box) =>
        x > box.x - sideRoom && x < box.x + box.width + sideRoom && y > box.y - footRoom && y < box.y + box.depth + footRoom * 2,
    );
  });
  const grid = { cell, columns, rows, open };
  grids.set(plan, grid);
  return grid;
}

function nearestOpen(grid: Grid, point: Point): number {
  let best = 0;
  let bestDistance = Infinity;
  grid.open.forEach((isOpen, index) => {
    if (!isOpen) return;
    const center = centerOf(grid, index);
    const distance = Math.hypot(center.x - point.x, center.y - point.y);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

function centerOf(grid: Grid, index: number): Point {
  return { x: ((index % grid.columns) + 0.5) * grid.cell, y: (Math.floor(index / grid.columns) + 0.5) * grid.cell };
}

function clear(grid: Grid, from: Point, to: Point): boolean {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (grid.cell / 2));
  for (let step = 0; step <= steps; step += 1) {
    const t = steps === 0 ? 0 : step / steps;
    const column = Math.floor((from.x + (to.x - from.x) * t) / grid.cell);
    const row = Math.floor((from.y + (to.y - from.y) * t) / grid.cell);
    if (!grid.open[row * grid.columns + column]) return false;
  }
  return true;
}

/** A* over the grid. The plans are small, so a plain list is fast enough as the queue. */
function search(grid: Grid, start: number, goal: number): number[] {
  const goalPoint = centerOf(grid, goal);
  const cost = new Map<number, number>([[start, 0]]);
  const cameFrom = new Map<number, number>();
  const frontier = [{ index: start, score: 0 }];
  while (frontier.length > 0) {
    let next = 0;
    for (let i = 1; i < frontier.length; i += 1) if (frontier[i]!.score < frontier[next]!.score) next = i;
    const current = frontier.splice(next, 1)[0]!.index;
    if (current === goal) break;
    const column = current % grid.columns;
    const row = Math.floor(current / grid.columns);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = column + dx;
        const y = row + dy;
        if ((dx === 0 && dy === 0) || x < 0 || y < 0 || x >= grid.columns || y >= grid.rows) continue;
        const index = y * grid.columns + x;
        if (!grid.open[index]) continue;
        const total = cost.get(current)! + (dx !== 0 && dy !== 0 ? 1.414 : 1);
        if (total >= (cost.get(index) ?? Infinity)) continue;
        cost.set(index, total);
        cameFrom.set(index, current);
        const point = centerOf(grid, index);
        frontier.push({ index, score: total + Math.hypot(point.x - goalPoint.x, point.y - goalPoint.y) / grid.cell });
      }
    }
  }
  const trail = [goal];
  while (trail[0] !== start) {
    const previous = cameFrom.get(trail[0]!);
    if (previous === undefined) return [start, goal];
    trail.unshift(previous);
  }
  return trail;
}

/** Points to walk through after `from`, ending exactly at `to`. */
export function findPath(plan: Plan, from: Point, to: Point): Point[] {
  const grid = gridFor(plan);
  const cells = search(grid, nearestOpen(grid, from), nearestOpen(grid, to)).map((index) => centerOf(grid, index));

  // Straighten: skip every point that can be reached directly.
  const straight: Point[] = [cells[0]!];
  let anchor = 0;
  while (anchor < cells.length - 1) {
    let reach = cells.length - 1;
    while (reach > anchor + 1 && !clear(grid, cells[anchor]!, cells[reach]!)) reach -= 1;
    straight.push(cells[reach]!);
    anchor = reach;
  }

  // Round the corners so nobody turns on the spot.
  const route = [from, ...straight, to];
  const rounded: Point[] = [];
  for (let i = 0; i < route.length - 1; i += 1) {
    const a = route[i]!;
    const b = route[i + 1]!;
    if (i > 0) rounded.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
    if (i < route.length - 2) rounded.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
  }
  rounded.push(to);
  return rounded;
}
