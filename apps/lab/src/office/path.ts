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
  const cell = Math.floor(point.y / grid.cell) * grid.columns + Math.floor(point.x / grid.cell);
  if (grid.open[cell]) return cell;
  let best = -1;
  let bestDistance = Infinity;
  grid.open.forEach((isOpen, index) => {
    if (!isOpen) return;
    const center = centerOf(grid, index);
    const distance = (center.x - point.x) ** 2 + (center.y - point.y) ** 2;
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

// Only rebuild the occupied cells for a new trip. The furniture map stays cached.
function withPeople(plan: Plan, people: Point[]): Grid {
  const grid = gridFor(plan);
  if (!people.length) return grid;
  const open = grid.open.slice();
  const radius = 44 * plan.figure;
  const { columns, rows, cell } = grid;
  for (const person of people) {
    const left = Math.max(0, Math.floor((person.x - radius) / cell));
    const right = Math.min(columns - 1, Math.floor((person.x + radius) / cell));
    const top = Math.max(0, Math.floor((person.y - radius) / cell));
    const bottom = Math.min(rows - 1, Math.floor((person.y + radius) / cell));
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right; x += 1) {
        const dx = (x + 0.5) * cell - person.x;
        const dy = (y + 0.5) * cell - person.y;
        if (dx * dx + dy * dy < radius * radius) open[y * columns + x] = false;
      }
    }
  }
  return { ...grid, open };
}

/** Nearby overflow space when the named standing spots are too close together. */
export function standingRoom(plan: Plan, point: Point, occupied: Point[]): Point {
  if (occupied.every((other) => Math.hypot(point.x - other.x, point.y - other.y) >= 44 * plan.figure)) return point;
  const grid = withPeople(plan, occupied);
  const index = nearestOpen(grid, point);
  return index === -1 ? point : centerOf(grid, index);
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
    if (previous === undefined) return [];
    trail.unshift(previous);
  }
  return trail;
}

/** Points to walk through after `from`, ending exactly at `to`. */
export function findPath(plan: Plan, from: Point, to: Point, people: Point[] = []): Point[] {
  if (Math.hypot(to.x - from.x, to.y - from.y) < 0.01) return [];
  const grid = withPeople(plan, people);
  if (clear(grid, from, to)) return [to];
  const start = nearestOpen(grid, from);
  const goal = nearestOpen(grid, to);
  const cells = start < 0 || goal < 0 ? [] : search(grid, start, goal).map((index) => centerOf(grid, index));
  // A person in a narrow doorway can temporarily split the room. Keep the
  // furniture-aware route in that case instead of cutting across the table.
  if (!cells.length) return people.length ? findPath(plan, from, to) : [to];

  // Include the exact start and end in straightening. Always steering to
  // their grid centers makes a walker double back before sitting down.
  cells.push(to);
  const route: Point[] = [from];
  for (let next = 0; next < cells.length;) {
    let reach = cells.length - 1;
    while (reach > next && !clear(grid, route.at(-1)!, cells[reach]!)) reach -= 1;
    route.push(cells[reach]!);
    next = reach + 1;
  }

  // Round corners only as far as the aisle allows. A long segment should
  // never pull a turn through a table or desk.
  const rounded: Point[] = [];
  for (let i = 1; i < route.length - 1; i += 1) {
    const bend = route[i]!;
    const towards = (point: Point) => {
      const dx = point.x - bend.x;
      const dy = point.y - bend.y;
      const t = Math.min(0.35, (18 * plan.figure) / Math.hypot(dx, dy));
      return { x: bend.x + dx * t, y: bend.y + dy * t };
    };
    const a = towards(route[i - 1]!);
    const b = towards(route[i + 1]!);
    if (clear(grid, a, b)) rounded.push(a, b);
    else rounded.push(bend);
  }
  rounded.push(to);
  return rounded;
}
