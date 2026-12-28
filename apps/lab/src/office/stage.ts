import { BOT_IDS, type Bot, type BotId, type Zone } from "../bots.ts";
import { findPath, standingRoom } from "./path.ts";
import { spotFor, type Plan, type Point } from "./plan.ts";

/** Stage coordinates are in plan units. Only rendering and labels use CSS pixels. */
interface Actor extends Point {
  id: BotId;
  height: number;
  target: Point;
  path: Point[];
  remaining: number;
  speed: number;
  pace: number;
  delay: number;
  /** Home follows the assigned work. Only simulated workers take short errands. */
  home: Zone;
  zone: Zone;
  still: boolean;
  working: boolean;
  resting: number;
  patience: number;
  figure: HTMLElement | null;
  bubble: HTMLElement | null;
  bubbleSize: { width: number; height: number };
}

export interface Place extends Point {
  zone: Zone;
  walking: boolean;
  /** Half the width of the bot or its bubble, whichever is wider. */
  reach: number;
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const FIGURE_HEIGHT: Record<BotId, number> = { dot: 59, claude: 41, grokbot: 60, muse: 60 };
const ERRAND_SECONDS = 5;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function createActor(plan: Plan, id: BotId, index: number): Actor {
  const target = spotFor(plan, id, "desk");
  return {
    ...target, id, height: FIGURE_HEIGHT[id], target, path: [], remaining: 0, speed: 0, pace: plan.speed, delay: 0,
    home: "desk", zone: "desk", still: false, working: false,
    resting: 0, patience: 4 + index * 2.5,
    figure: null, bubble: null, bubbleSize: { width: 0, height: 0 },
  };
}

export class Stage {
  private readonly actors: Record<BotId, Actor>;
  private active: Actor[] = [];
  private plan: Plan;
  private scale = 1;
  private held: BotId | null = null;
  private ambient = true;
  private reduced = false;
  private running = false;
  private frame: number | undefined;
  private last = 0;
  private readonly positions = new WeakMap<HTMLElement, Point>();
  private controls: Bounds[] = [];
  private operator?: Point;
  private reviewing?: BotId;
  private delivery?: { id: BotId; zone: Zone; onArrival: () => void };

  /** Fires on actual arrival, including a reduced-motion cut or a resize.
   * Simulated detours and pauses must never start the projector. */
  onArrival(id: BotId, zone: Zone, onArrival: () => void) {
    const delivery = { id, zone, onArrival };
    this.delivery = delivery;
    this.checkArrival();
    return () => { if (this.delivery === delivery) this.delivery = undefined; };
  }

  private checkArrival() {
    if (!this.delivery) return;
    const { id, zone, onArrival } = this.delivery;
    const actor = this.actors[id];
    if (this.active.includes(actor) && actor.zone === zone && !actor.path.length) {
      this.delivery = undefined;
      onArrival();
    }
  }

  constructor(plan: Plan) {
    this.plan = plan;
    this.actors = Object.fromEntries(
      BOT_IDS.map((id, index) => [id, createActor(plan, id, index)]),
    ) as Record<BotId, Actor>;
  }

  start(): void {
    this.running = true;
    this.wake();
  }

  stop(): void {
    this.running = false;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.paint();
  }

  private wake(now = performance.now()): void {
    if (!this.running || this.reduced || this.frame !== undefined) return;
    if (!this.active.some((actor) => this.canMove(actor) && (actor.path.length || (this.ambient && actor.working)))) return;
    this.last = now;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.frame = undefined;
    if (this.reduced || !this.running) return;
    // Keep slower renderers in sync with the show. Integrate a long frame in
    // small strides, but never fast-forward a trip after a background sleep.
    const elapsed = Math.max(0, (now - this.last) / 1000);
    const dt = elapsed > 0.5 ? 0.06 : elapsed;
    let changed = false;
    for (const actor of this.active) {
      if (!this.canMove(actor)) continue;
      if (!actor.path.length) {
        if (this.ambient && actor.working) this.linger(actor, dt);
        continue;
      }
      const travel = dt - actor.delay;
      actor.delay = Math.max(0, -travel);
      if (travel <= 0) continue;
      const steps = Math.ceil(travel * 30);
      for (let i = 0; i < steps && actor.path.length; i++) this.walk(actor, travel / steps);
      changed = true;
    }
    if (changed) this.paint(this.active.some((actor) => this.walking(actor)) ? dt : 0);
    this.wake(now);
  };

  attach(id: BotId, part: "figure" | "bubble", element: HTMLElement | null): void {
    this.actors[id][part] = element;
  }

  /** Read label sizes together, only on content, font or layout changes. */
  measure(): void {
    const room = this.active[0]?.figure?.parentElement;
    this.controls = [];
    if (room) {
      const origin = room.getBoundingClientRect();
      const fixed = ".sky-toggle, .stack-switch, .tool-shelf, .radio, .launch, .compass-seat, .view-shelf, .roster bdi, .roster small, .projected button";
      for (const control of room.querySelectorAll(fixed)) {
        const box = control.getBoundingClientRect();
        if (box.width && box.height) this.controls.push({
          left: box.left - origin.left, right: box.right - origin.left,
          top: box.top - origin.top, bottom: box.bottom - origin.top,
        });
      }
    }
    for (const actor of this.active) {
      const node = actor.bubble;
      if (node) actor.bubbleSize = { width: node.offsetWidth, height: node.offsetHeight };
    }
    this.paint();
  }

  layout(plan: Plan, scale: number): void {
    this.scale = scale;
    if (plan !== this.plan) {
      const before = this.plan;
      this.plan = plan;
      // Project feet and reserved spots into the resized room. Keep the
      // current trip, speed, pause and dwell time across orientation changes.
      const project = (p: Point) => ({
        x: p.x * plan.width / before.width,
        y: plan.wall + (p.y - before.wall) * (plan.height - plan.wall) / (before.height - before.wall),
      });
      for (const actor of this.active) {
        const atDesk = distance(actor, spotFor(before, actor.id, "desk")) < 0.01;
        Object.assign(actor, atDesk ? spotFor(plan, actor.id, "desk") : project(actor));
        actor.target = project(actor.target);
      }
      for (const actor of this.active) {
        actor.target = this.destination(actor, actor.zone, actor.target);
        if (actor.path.length && !this.reduced) this.route(actor);
        else this.arrive(actor);
      }
    }
    this.paint();
    this.wake();
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced;
    if (reduced) {
      for (const actor of this.active) {
        if (actor.zone !== actor.home) this.send(actor, actor.home);
        else this.arrive(actor);
      }
    }
    this.paint();
    this.wake();
  }

  setAmbient(enabled: boolean): void {
    this.ambient = enabled;
    if (!enabled) {
      for (const actor of this.active) {
        if (actor.zone !== actor.home) this.send(actor, actor.home);
        else if (actor.path.length) actor.pace = Math.max(actor.pace, actor.remaining / 3);
      }
    }
    this.paint();
    this.wake();
  }

  setBots(bots: Bot[], operator?: Point, reviewing?: BotId): void {
    const moved = this.operator !== operator;
    this.operator = operator;
    const lastReviewer = this.reviewing;
    this.reviewing = reviewing;
    const previous = this.active;
    const departures: Actor[] = [];
    this.active = BOT_IDS.filter((id) => bots.some((bot) => bot.id === id)).map((id) => this.actors[id]);
    for (const actor of previous) {
      if (!this.active.includes(actor) && actor.figure) actor.figure.dataset.walking = "false";
    }
    for (const actor of this.active) {
      const bot = bots.find((item) => item.id === actor.id)!;
      actor.height = !bot.threadLook ? FIGURE_HEIGHT[actor.id] : bot.threadLook === "claude" ? 41 : 60;
      if (!previous.includes(actor)) {
        actor.target = spotFor(this.plan, actor.id, "desk");
        actor.home = actor.zone = "desk";
        actor.resting = 0;
        this.arrive(actor);
      }
      actor.still = bot.mood === "paused" || bot.mood === "away";
      actor.working = bot.mood === "working";
      if (actor.still) actor.speed = 0;
      const switchSide = bot.zone === "table" && (actor.id === lastReviewer) !== (actor.id === reviewing);
      if (actor.home !== bot.zone || (!actor.working && actor.zone !== bot.zone) || (moved && bot.zone === "nook") || switchSide) {
        actor.home = bot.zone;
        this.assign(actor, bot.zone);
        departures.push(actor);
      }
    }
    // Reserve all destinations before planning the first walk.
    for (const actor of departures) this.route(actor);
    this.paint();
    this.wake();
  }

  /** Keep the selected bot steady while its inspector is open. */
  hold(id: BotId | null): void {
    this.held = id;
    if (id) this.actors[id].speed = 0;
    this.paint();
    this.wake();
  }

  private canMove(actor: Actor): boolean {
    return !actor.still && this.held !== actor.id;
  }

  private walking(actor: Actor): boolean {
    return this.running && !this.reduced && this.canMove(actor) && actor.speed > 0 && actor.path.length > 0;
  }

  whereIs(id: BotId): Place {
    const actor = this.actors[id];
    return {
      zone: actor.zone,
      walking: this.active.includes(actor) && this.walking(actor),
      x: actor.x * this.scale,
      y: actor.y * this.scale,
      reach: Math.max(actor.bubbleSize.width, 48 * this.plan.figure * this.scale) / 2,
    };
  }

  // Desks are personal. Elsewhere take the closest free spot instead of
  // walking through the group to reach an arbitrary assigned position.
  private destination(actor: Actor, zone: Zone, from: Point): Point {
    if (zone === "desk") return spotFor(this.plan, actor.id, zone);
    const used = this.active.filter((other) => other !== actor).map((other) =>
      this.canMove(other) ? other.target : other);
    if (zone === "nook" && this.operator) return standingRoom(this.plan, this.operator, used);
    if (zone === "table" && actor.id === this.reviewing) {
      // The prints cover the back edge of the table. Leave the face clear.
      const side = Object.values(this.plan.spots.table).reduce((a, b) => a.x > b.x ? a : b);
      return standingRoom(this.plan, side, used);
    }
    const spots = Object.values(this.plan.spots[zone]).sort((a, b) => distance(from, a) - distance(from, b));
    const available = spots.find((point) => used.every((other) => distance(point, other) >= 44 * this.plan.figure));
    return available ?? standingRoom(this.plan, spotFor(this.plan, actor.id, zone), used);
  }

  private arrive(actor: Actor): void {
    Object.assign(actor, actor.target);
    actor.path = [];
    actor.remaining = actor.speed = actor.delay = 0;
  }

  private assign(actor: Actor, zone: Zone): void {
    actor.zone = zone;
    actor.resting = 0;
    actor.target = this.destination(actor, zone, actor);
    actor.path = [];
  }

  private send(actor: Actor, zone: Zone): void {
    this.assign(actor, zone);
    this.route(actor);
  }

  private route(actor: Actor): void {
    if (this.reduced) return this.arrive(actor);
    const neighbors = this.active.filter((other) => other !== actor);
    const occupied = neighbors.flatMap((other) => this.canMove(other) && distance(other, other.target) > 0.01
      ? [other, other.target] : [other]);
    this.plot(actor, occupied);
    if (!actor.path.length || actor.speed || actor.still) return;
    const moving = neighbors.filter((other) => other.path.length && this.canMove(other));
    actor.delay = 0;
    if (!moving.length) return;
    const trip = this.departure(actor, moving);
    actor.delay = trip.delay;
    // Staggering is enough for crossing paths. When two walkers meet head
    // on in an aisle, also try a route around their predicted meeting point.
    if (trip.obstacle && trip.clearance < 35 * this.plan.figure) {
      const detour = { ...actor };
      this.plot(detour, [...occupied, trip.obstacle]);
      const alternate = this.departure(detour, moving);
      if (alternate.clearance > trip.clearance) Object.assign(actor, detour, { delay: alternate.delay });
    }
  }

  private plot(actor: Actor, occupied: Point[]): void {
    actor.path = findPath(this.plan, actor, actor.target, occupied);
    if (!actor.path.length) return this.arrive(actor);
    let from: Point = actor;
    actor.remaining = 0;
    for (const point of actor.path) {
      actor.remaining += distance(from, point);
      from = point;
    }
    // Cross a larger room in time for the next scene, without rushing a
    // short trip. Budget for staggered departures and slowing to a stop.
    actor.pace = this.ambient ? this.plan.speed : Math.max(this.plan.speed, actor.remaining / 3);
  }

  /** Choose a gap between crossing walkers once, before leaving the desk.
   * Sample the actual stride at 12Hz rather than steering every frame. */
  private departure(actor: Actor, moving: Actor[]) {
    const predict = (walker: Actor) => {
      const copy = { ...walker, path: walker.path.slice() };
      const positions: Point[] = [walker];
      while (copy.path.length && positions.length < 120) {
        this.walk(copy, 1 / 12);
        positions.push({ x: copy.x, y: copy.y });
      }
      return positions;
    };
    const others = moving.map((other) => ({ points: predict(other), start: Math.round(other.delay * 12) }));
    const trip = predict(actor);
    let best = { clearance: -1, delay: 0, obstacle: undefined as Point | undefined };
    // Allow short walks more time to yield, keeping arrival under four seconds.
    const budget = Math.min(17, Math.max(10, 48 - trip.length));
    for (let start = 0; start <= budget; start++) {
      let clearance = 44 * this.plan.figure;
      let obstacle: Point | undefined;
      for (const other of others) {
        const end = Math.max(trip.length + start, other.points.length + other.start);
        for (let t = 0; t < end; t++) {
          const a = trip[Math.max(0, t - start)] ?? trip.at(-1)!;
          const b = other.points[Math.max(0, t - other.start)] ?? other.points.at(-1)!;
          const gap = distance(a, b);
          if (gap < clearance) {
            clearance = gap;
            if (!obstacle || distance(actor, b) > 44 * this.plan.figure) obstacle = b;
          }
          if (clearance <= best.clearance) break;
        }
      }
      if (clearance > best.clearance) {
        best = { clearance, delay: start / 12, obstacle };
        if (clearance >= 44 * this.plan.figure) break;
      }
    }
    return best;
  }

  private walk(actor: Actor, dt: number): void {
    // Accelerate from rest, then brake with enough distance to land gently.
    const acceleration = actor.pace * 3.8;
    const speed = Math.min(actor.pace, actor.speed + acceleration * dt, Math.sqrt(2 * acceleration * actor.remaining));
    let left = (actor.speed + speed) * 0.5 * dt;
    actor.speed = speed;
    actor.remaining = Math.max(0, actor.remaining - left);
    while (left > 0 && actor.path.length) {
      const next = actor.path[0]!;
      const length = distance(actor, next);
      if (length <= left) {
        actor.x = next.x;
        actor.y = next.y;
        actor.path.shift();
        left -= length;
      } else {
        actor.x += (next.x - actor.x) * left / length;
        actor.y += (next.y - actor.y) * left / length;
        break;
      }
    }
    if (!actor.path.length || !actor.remaining) this.arrive(actor);
  }

  private linger(actor: Actor, dt: number): void {
    actor.resting += dt;
    if (actor.zone !== actor.home) {
      if (actor.resting > ERRAND_SECONDS) this.send(actor, actor.home);
      return;
    }
    if (actor.resting < actor.patience) return;
    // Avoid synchronized idle loops and crowding the coffee machine.
    actor.patience = 12 + Math.random() * 12;
    actor.resting = 0;
    const choices = (["nook", "board", "table"] as const).filter((zone) =>
      !this.active.some((other) => other.zone === zone));
    const destination = choices[Math.floor(Math.random() * choices.length)];
    if (destination) this.send(actor, destination);
  }

  private move(element: HTMLElement, x: number, y: number): void {
    const last = this.positions.get(element);
    if (last && last.x === x && last.y === y) return;
    this.positions.set(element, { x, y });
    element.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
  }

  private paint(dt = 0): void {
    const { plan, scale } = this;
    if (scale <= 0) return;
    const unit = plan.figure * scale;
    const blocked = [...this.controls];
    for (const actor of this.active) {
      const { figure } = actor;
      if (!figure) continue;
      const x = actor.x * scale;
      const y = actor.y * scale;
      const top = y - actor.height * unit;
      blocked.push({ left: x - 22 * unit, right: x + 22 * unit, top, bottom: y - 6 * unit });
      this.move(figure, x, y);
      const depth = String(Math.round(actor.y));
      if (figure.style.zIndex !== depth) figure.style.zIndex = depth;
      const walking = this.walking(actor);
      const arrived = String(actor.path.length === 0);
      if (figure.dataset.walking !== String(walking)) figure.dataset.walking = String(walking);
      if (figure.dataset.arrived !== arrived) figure.dataset.arrived = arrived;
      if (figure.dataset.zone !== actor.zone) figure.dataset.zone = actor.zone;
      if (walking) {
        const dx = actor.path[0]!.x - actor.x;
        const facing = dx < 0 ? "left" : "right";
        if (Math.abs(dx) > 1 && figure.dataset.facing !== facing) figure.dataset.facing = facing;
      }
    }

    this.checkArrival();
    // Reserve all faces before placing any labels. Stable cast order avoids
    // two labels trading places every time their characters cross paths.
    for (const actor of this.active) {
      const { bubble, bubbleSize } = actor;
      if (!bubble || !actor.figure || !bubbleSize.width || bubble.dataset.featured === "false") continue;
      const box = labelBox(
        actor.x * scale, actor.y * scale - actor.height * unit,
        bubbleSize, plan.width * scale, plan.height * scale, blocked,
        dt && !this.reduced ? this.positions.get(bubble) : undefined, dt,
      );
      blocked.push(box);
      // Resting type stays on whole pixels, even as Safari changes its bars.
      if (this.walking(actor)) this.move(bubble, box.left, box.top);
      else this.move(bubble, Math.round(box.left), Math.round(box.top));
    }
  }
}

// A free rectangle nearest the ideal position is either at the ideal point
// itself or flush against the edge of a face, another label or the room.
function labelBox(
  center: number, head: number, { width, height }: { width: number; height: number },
  roomWidth: number, roomHeight: number, blocked: Bounds[], previous: Point | undefined, dt: number,
): Bounds {
  const gap = 4;
  const maxX = roomWidth - width - gap;
  const maxY = roomHeight - height - gap;
  const x = Math.max(gap, Math.min(maxX, center - width / 2));
  const y = Math.max(gap, Math.min(maxY, head - height - gap));
  // Ease out of displaced positions. Leave a small tolerance at boundaries
  // so subpixel rounding cannot flip between equivalent placements.
  const margin = gap - 0.05;
  const free = (left: number, top: number) => !blocked.some((b) =>
    left + width + margin > b.left && left < b.right + margin &&
    top + height + margin > b.top && top < b.bottom + margin);
  const ease = Math.exp(-dt * 22);
  const anchorX = previous ? x + (previous.x - x) * ease : x;
  const anchorY = previous ? y + (previous.y - y) * ease : y;
  let left = anchorX;
  let top = anchorY;
  if (!free(left, top)) {
    const xs = [x, anchorX, gap, maxX];
    const ys = [y, anchorY, gap, maxY];
    for (const box of blocked) {
      xs.push(box.left - width - gap, box.right + gap);
      ys.push(box.top - height - gap, box.bottom + gap);
    }
    let best = Infinity;
    for (const row of ys) {
      if (row < gap || row > maxY) continue;
      for (const col of xs) {
        if (col < gap || col > maxX) continue;
        const cost = Math.abs(col - anchorX) + Math.abs(row - anchorY) + 2 * Math.max(0, row - y);
        if (cost >= best || !free(col, row)) continue;
        left = col;
        top = row;
        best = cost;
      }
    }
  }
  return { left, top, right: left + width, bottom: top + height };
}
