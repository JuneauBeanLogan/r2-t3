import { BOT_IDS, type Bot, type BotId, type Zone } from "../bots.ts";
import { findPath } from "./path.ts";
import { spotFor, type Plan, type Point } from "./plan.ts";

/**
 * Moves the bots. React says where each one belongs; this class walks them there and writes
 * transforms straight to the elements, so 60 updates a second never touch React.
 */

interface Actor extends Point {
  id: BotId;
  path: Point[];
  speed: number;
  /** Where the bus puts this bot. */
  home: Zone;
  /** Where it is or is walking to. Differs from `home` during a short errand. */
  zone: Zone;
  still: boolean;
  resting: number;
  patience: number;
  figure: HTMLElement | null;
  bubble: HTMLElement | null;
  bubbleSize: { width: number; height: number };
  bubbleLift: number;
}

export interface Place extends Point {
  zone: Zone;
  walking: boolean;
  /** Half the width of the bot or its bubble, whichever is wider. */
  reach: number;
}

/** From the feet to the top of the head, so each bubble sits just above its bot. Clawd is wide and low. */
const FIGURE_HEIGHT: Record<BotId, number> = { dot: 59, claude: 41, grokbot: 60, muse: 60 };
const ERRAND_SECONDS = 5;

export class Stage {
  private actors: Record<BotId, Actor>;
  private plan: Plan;
  private scale = 1;
  private held: BotId | null = null;
  private reduced = false;
  private frame = 0;
  private last = 0;

  constructor(plan: Plan) {
    this.plan = plan;
    this.actors = Object.fromEntries(
      BOT_IDS.map((id, index) => [
        id,
        {
          id,
          ...spotFor(plan, id, "desk"),
          path: [],
          speed: 0,
          home: "desk",
          zone: "desk",
          still: false,
          resting: 0,
          patience: 5 + index * 4,
          figure: null,
          bubble: null,
          bubbleSize: { width: 0, height: 0 },
          bubbleLift: 0,
        } satisfies Actor,
      ]),
    ) as unknown as Record<BotId, Actor>;
  }

  start(): void {
    this.last = performance.now();
    const loop = (now: number) => {
      this.step(Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
      this.paint();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
  }

  attach(id: BotId, part: "figure" | "bubble", element: HTMLElement | null): void {
    this.actors[id][part] = element;
  }

  /** Bubble sizes only change with their text, so they are read once per change. */
  measure(): void {
    for (const actor of Object.values(this.actors)) {
      if (actor.bubble) actor.bubbleSize = { width: actor.bubble.offsetWidth, height: actor.bubble.offsetHeight };
    }
    if (this.reduced) this.paint();
  }

  layout(plan: Plan, scale: number): void {
    if (plan !== this.plan) {
      this.plan = plan;
      for (const actor of Object.values(this.actors)) this.place(actor, actor.zone);
    }
    this.scale = scale;
    this.paint();
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced;
    if (!reduced) return;
    for (const actor of Object.values(this.actors)) this.place(actor, actor.home);
    this.paint();
  }

  setBots(bots: Bot[]): void {
    for (const bot of bots) {
      const actor = this.actors[bot.id];
      actor.still = bot.mood === "paused" || bot.mood === "away";
      if (actor.home === bot.zone) continue;
      actor.home = bot.zone;
      this.send(actor, bot.zone);
    }
    if (this.reduced) this.paint();
  }

  /** A held bot stands still, so the card that is open about it stays next to it. */
  hold(id: BotId | null): void {
    this.held = id;
  }

  whereIs(id: BotId): Place {
    const actor = this.actors[id];
    return {
      zone: actor.zone,
      walking: actor.path.length > 0,
      x: actor.x * this.scale,
      y: actor.y * this.scale,
      reach: Math.max(actor.bubbleSize.width, 48 * this.plan.figure * this.scale) / 2,
    };
  }

  private place(actor: Actor, zone: Zone): void {
    Object.assign(actor, spotFor(this.plan, actor.id, zone), { zone, path: [], speed: 0, resting: 0 });
  }

  private send(actor: Actor, zone: Zone): void {
    if (this.reduced) {
      this.place(actor, zone);
      return;
    }
    actor.zone = zone;
    actor.resting = 0;
    actor.path = findPath(this.plan, actor, spotFor(this.plan, actor.id, zone));
  }

  private step(dt: number): void {
    for (const actor of Object.values(this.actors)) {
      if (actor.still || this.held === actor.id) {
        actor.speed = 0;
        continue;
      }
      if (actor.path.length > 0) this.walk(actor, dt);
      else this.linger(actor, dt);
    }
  }

  private walk(actor: Actor, dt: number): void {
    let ahead = 0;
    let from: Point = actor;
    for (const point of actor.path) {
      ahead += Math.hypot(point.x - from.x, point.y - from.y);
      from = point;
    }
    const top = this.plan.speed * Math.min(1, 0.35 + ahead / (this.plan.speed * 0.5));
    actor.speed += (top - actor.speed) * Math.min(1, dt * 7);
    let left = actor.speed * dt;
    while (left > 0 && actor.path.length > 0) {
      const next = actor.path[0]!;
      const distance = Math.hypot(next.x - actor.x, next.y - actor.y);
      if (distance <= left) {
        actor.x = next.x;
        actor.y = next.y;
        actor.path.shift();
        left -= distance;
      } else {
        actor.x += ((next.x - actor.x) / distance) * left;
        actor.y += ((next.y - actor.y) / distance) * left;
        left = 0;
      }
    }
  }

  /** Nobody sits forever. After a while a bot stretches its legs, then goes back to where it belongs. */
  private linger(actor: Actor, dt: number): void {
    if (this.reduced) return;
    actor.resting += dt;
    if (actor.zone !== actor.home) {
      if (actor.resting > ERRAND_SECONDS) this.send(actor, actor.home);
      return;
    }
    if (actor.resting < actor.patience) return;
    actor.patience = 16 + Math.random() * 14;
    this.send(actor, actor.home === "nook" ? "board" : "nook");
  }

  private paint(): void {
    const { plan, scale } = this;
    for (const actor of Object.values(this.actors)) {
      const { figure } = actor;
      if (!figure) continue;
      const walking = actor.path.length > 0 && !actor.still && this.held !== actor.id;
      figure.style.transform = `translate3d(${(actor.x * scale).toFixed(2)}px, ${(actor.y * scale).toFixed(2)}px, 0)`;
      figure.style.zIndex = String(Math.round(actor.y));
      figure.dataset.walking = String(walking);
      if (walking) figure.dataset.facing = actor.path[0]!.x < actor.x - 0.5 ? "left" : "right";
    }

    // Front bubbles keep their place. Ones behind move up until nothing overlaps.
    const placed: Array<{ left: number; right: number; top: number; bottom: number }> = [];
    const frontFirst = Object.values(this.actors).sort((a, b) => b.y - a.y);
    for (const actor of frontFirst) {
      const { bubble, bubbleSize: size } = actor;
      if (!bubble || size.width === 0) continue;
      const roomWidth = plan.width * scale;
      const gap = 4;
      const center = actor.x * scale;
      const preferred = Math.min(Math.max(gap, center - size.width / 2), roomWidth - size.width - gap);
      const rest = (actor.y - FIGURE_HEIGHT[actor.id] * plan.figure) * scale - 5 - size.height;
      // Ease back towards the bot, but always test the actual painted position.
      const lift = this.reduced ? 0 : actor.bubbleLift * 0.82;
      let top = Math.max(gap, Math.round(rest - lift));
      let left = preferred;
      for (;;) {
        const row = placed.filter((box) => top < box.bottom + gap && top + size.height > box.top - gap);
        const hits = (x: number) => row.some((box) => x < box.right + gap && x + size.width > box.left - gap);
        if (!hits(left)) break;
        const above = Math.min(...row.map((box) => box.top)) - gap - size.height;
        if (above >= gap) {
          top = above;
          continue;
        }
        // Against the back wall, use the nearest free space alongside other labels.
        const side = row
          .flatMap((box) => [box.left - gap - size.width, box.right + gap])
          .filter((x) => x >= gap && x + size.width <= roomWidth - gap && !hits(x))
          .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))[0];
        if (side !== undefined) left = side;
        else top = Math.max(...placed.map((box) => box.bottom)) + gap;
        break;
      }
      actor.bubbleLift = Math.max(0, rest - top);
      placed.push({ left, right: left + size.width, top, bottom: top + size.height });
      bubble.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
    }
  }
}
