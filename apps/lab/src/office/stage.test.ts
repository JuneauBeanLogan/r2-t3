import { afterEach, describe, expect, it, vi } from "vitest";
import { BOT_IDS, type Bot, type BotId, type Mood, type Zone } from "../bots.ts";
import { findPath } from "./path.ts";
import { footprints, portraitPlan, spotFor, WIDE, type Plan, type Point } from "./plan.ts";
import { advance, begin, castProject, STEP_MS } from "./projects.ts";
import { Stage } from "./stage.ts";

const bot = (id: BotId, zone: Zone, mood: Mood = "working"): Bot => ({
  id, name: id, mood, zone, role: "", task: "", label: "", brief: [], speech: null,
});
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function setup(plan = portraitPlan(672), scale = 1) {
  let now = 0;
  let token = 0;
  const pending = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    pending.set(++token, callback);
    return token;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => pending.delete(id));
  const frame = (ms = 1000 / 60) => {
    now += ms;
    for (const [id, callback] of [...pending]) {
      pending.delete(id);
      callback(now);
    }
  };
  const run = (ms: number, fps = 60) => {
    for (let i = 0; i < Math.round(ms * fps / 1000); i++) frame(1000 / fps);
  };
  const stage = new Stage(plan);
  stage.setAmbient(false);
  stage.layout(plan, scale);
  const mutations = vi.fn();
  const tracked = () => new Proxy<Record<string, string>>({}, {
    set(target, key: string, value: string) {
      mutations(key, value);
      target[key] = value;
      return true;
    },
  });
  const sky = { offsetLeft: Math.round(plan.width * scale) - 50, offsetTop: 5, offsetWidth: 44, offsetHeight: 44 };
  const parentElement = {
    getBoundingClientRect: () => ({ left: 15, top: 52 }),
    querySelectorAll: (selector: string) => selector.includes(".sky-toggle") ? [{
      getBoundingClientRect: () => ({
        left: 15 + sky.offsetLeft, right: 15 + sky.offsetLeft + 44, width: 44,
        top: 52 + sky.offsetTop, bottom: 52 + sky.offsetTop + 44, height: 44,
      }),
    }] : [],
  };
  const nodes = BOT_IDS.map((id) => {
    const figure = { style: tracked(), dataset: tracked(), parentElement };
    const bubble = { style: tracked(), dataset: {} as Record<string, string>, offsetWidth: 142, offsetHeight: 39 };
    stage.attach(id, "figure", figure as unknown as HTMLElement);
    stage.attach(id, "bubble", bubble as unknown as HTMLElement);
    return { id, figure, bubble };
  });
  return { stage, frame, run, mutations, nodes, pending, sky };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Office walkers", () => {
  it("keeps the projectionist beside the storyboard when the phone rotates", () => {
    const portrait = portraitPlan(672);
    const { stage } = setup(portrait);
    stage.setReduced(true);
    stage.setBots([bot("muse", "table")], undefined, "muse");
    for (const plan of [portrait, WIDE, portrait]) {
      stage.layout(plan, 1);
      expect(stage.whereIs("muse").x).toBeGreaterThan(plan.table.x + plan.table.width / 2);
    }
  });

  it("starts a screening once, only after the projectionist actually reaches the shelf", () => {
    const { stage, run } = setup();
    const arrived = vi.fn();
    stage.setBots([bot("muse", "desk"), bot("dot", "nook")]);
    stage.start();
    stage.onArrival("muse", "nook", arrived);
    stage.setBots([bot("muse", "nook"), bot("dot", "desk")], { x: 340, y: 220 });
    expect(arrived).not.toHaveBeenCalled();
    run(340);
    stage.stop();
    run(5000);
    expect(arrived).not.toHaveBeenCalled();
    stage.layout(WIDE, .6);
    stage.start();
    run(6000);
    expect(arrived).toHaveBeenCalledTimes(1);
    stage.measure();
    stage.setReduced(true);
    expect(arrived).toHaveBeenCalledTimes(1);
  });

  it("honors an abandoned walk and an immediate reduced-motion arrival", () => {
    const { stage } = setup();
    const arrived = vi.fn();
    stage.setBots([bot("muse", "nook")]);
    const stop = stage.onArrival("muse", "nook", arrived);
    stop();
    stage.setReduced(true);
    expect(arrived).not.toHaveBeenCalled();
    stage.onArrival("muse", "nook", arrived);
    expect(arrived).toHaveBeenCalledTimes(1);
  });

  it("keeps an inactive cast out of motion and stops updating settled positions", () => {
    const { stage, run, mutations, nodes, pending } = setup();
    stage.setBots([bot("dot", "board")]);
    stage.measure();
    stage.start();
    run(500);
    expect(nodes[0]!.figure.dataset).toMatchObject({ walking: "true", arrived: "false", zone: "board" });
    expect(nodes[1]!.figure.style.transform).toBeUndefined();
    run(4200);
    expect(nodes[0]!.figure.dataset).toMatchObject({ walking: "false", arrived: "true" });
    const position = stage.whereIs("dot");
    mutations.mockClear();
    stage.setBots([bot("dot", "board")]);
    run(30000);
    expect(stage.whereIs("dot")).toEqual(position);
    expect(mutations).not.toHaveBeenCalled();
    expect(pending.size).toBe(0);
  });

  it("pauses immediately, freezes an inspected bot and resumes a trip after rotation", () => {
    const { stage, run, nodes } = setup();
    stage.setBots([bot("dot", "board")]);
    stage.start();
    run(850);
    const moving = stage.whereIs("dot");
    expect(moving.walking).toBe(true);
    stage.hold("dot");
    run(400);
    expect(stage.whereIs("dot")).toEqual({ ...moving, walking: false });
    stage.setBots([bot("dot", "board", "paused")]);
    stage.hold(null);
    run(800);
    expect(nodes[0]!.figure.dataset).toMatchObject({ walking: "false", arrived: "false" });
    expect(stage.whereIs("dot")).toEqual({ ...moving, walking: false });
    stage.setBots([bot("dot", "board")]);
    run(400);
    const before = stage.whereIs("dot");
    stage.layout(portraitPlan(650), 1);
    expect(stage.whereIs("dot").walking).toBe(true);
    expect(gap(stage.whereIs("dot"), before)).toBeLessThan(22);
    stage.layout(WIDE, 0.55);
    expect(stage.whereIs("dot").walking).toBe(true);
    run(4200);
    expect(stage.whereIs("dot")).toMatchObject({ walking: false, zone: "board" });
  });

  it("uses the closest free station and skips both errands and walking in reduced motion", () => {
    const plan = portraitPlan(600);
    const { stage, run, pending } = setup(plan);
    stage.setReduced(true);
    stage.setAmbient(true);
    stage.setBots([bot("dot", "table")]);
    stage.start();
    const desk = spotFor(plan, "dot", "desk");
    const nearest = Math.min(...Object.values(plan.spots.table).map((point) => gap(point, desk)));
    expect(gap(stage.whereIs("dot"), desk)).toBeCloseTo(nearest);
    run(30000);
    expect(stage.whereIs("dot")).toMatchObject({ walking: false, zone: "table" });
    expect(pending.size).toBe(0);
    stage.setReduced(false);
    run(4500);
    expect(stage.whereIs("dot").zone).not.toBe("table");
    stage.setAmbient(false);
    run(5000);
    expect(stage.whereIs("dot")).toMatchObject({ walking: false, zone: "table" });
  });

  it("keeps a planner approaching from the right clear of the equipment shelf", () => {
    const plan = portraitPlan(686);
    const { stage } = setup(plan);
    stage.setReduced(true);
    stage.setBots([bot("dot", "board")]);
    const planner = stage.whereIs("dot");
    const shelf = plan.width - 179 - 9;
    expect(planner.x + 24 * plan.figure).toBeLessThan(shelf);
  });

  it("finds standing room for a full crew without stacking bots in the nook", () => {
    const plan = portraitPlan(752);
    const { stage, run } = setup(plan);
    stage.setBots(BOT_IDS.map((id) => bot(id, "nook")));
    stage.start();
    run(4300);
    const points = BOT_IDS.map((id) => stage.whereIs(id));
    for (const [i, point] of points.entries()) {
      expect(point).toMatchObject({ zone: "nook", walking: false });
      for (const other of points.slice(0, i)) expect(gap(point, other)).toBeGreaterThanOrEqual(44 * plan.figure);
    }
  });

  it("approaches the table without turning back at the last grid cell", () => {
    const plan = portraitPlan(510);
    const from = spotFor(plan, "dot", "board");
    const to = spotFor(plan, "dot", "table");
    const route = [from, ...findPath(plan, from, to)];
    expect(route.at(-1)).toEqual(to);
    expect(gap(route.at(-2)!, to)).toBeLessThan(gap(route.at(-3)!, to));
  });

  it("slows to rest consistently across frame rates and bounds a background tab wake", () => {
    const { stage, run, frame } = setup();
    stage.setBots([bot("dot", "desk")]);
    stage.start();
    const positions = [4, 30, 60, 120].map((fps) => {
      stage.setReduced(true);
      stage.setBots([bot("dot", "desk")]);
      stage.setReduced(false);
      stage.setBots([bot("dot", "board")]);
      run(1000, fps);
      return stage.whereIs("dot");
    });
    for (const point of positions) expect(gap(positions[0]!, point)).toBeLessThan(1);
    frame(60000);
    expect(gap(stage.whereIs("dot"), positions.at(-1)!)).toBeLessThan(12);
    stage.stop();
    expect(stage.whereIs("dot").walking).toBe(false);
  });
});

const rooms: [string, Plan, number][] = [
  ["narrow", portraitPlan(510), 0.82],
  ["tall", portraitPlan(740), 1],
  ["wide", WIDE, 0.42],
];

it.each(rooms)("keeps the cast, faces and labels clear during a %s project", (_, plan, scale) => {
  const { stage, nodes, frame, pending, sky } = setup(plan, scale);
  const obstacles = footprints(plan);
  const sizes = [59, 41, 60, 60];
  const bots = [bot("dot", "board"), bot("claude", "desk"), bot("grokbot", "nook"), bot("muse", "desk")];
  const scenes = [{ bots, ms: 4300 }];
  for (let run = begin(bots, "rocket"); run; run = advance(run)) {
    scenes.push({ bots: castProject(bots, run), ms: STEP_MS[run.step] });
  }
  scenes.push({ bots, ms: 4300 });
  stage.start();
  let closest = Infinity;
  let overlaps = 0;
  let throughFurniture = 0;
  for (const scene of scenes) {
    stage.setBots(scene.bots);
    stage.measure();
    for (let t = 0; t < scene.ms * 60 / 1000; t++) {
      frame();
      const points = nodes.map(({ id }) => stage.whereIs(id));
      const boxes = points.map(({ x, y }, i) => ({
        left: x - 20 * plan.figure * scale, right: x + 20 * plan.figure * scale,
        top: y - sizes[i]! * plan.figure * scale, bottom: y - 10 * plan.figure * scale,
      }));
      boxes.push({ left: sky.offsetLeft, top: sky.offsetTop, right: sky.offsetLeft + 44, bottom: sky.offsetTop + 44 });
      for (const [i, point] of points.entries()) {
        for (let j = 0; j < i; j++) closest = Math.min(closest, gap(point, points[j]!));
        if (obstacles.some((b) => point.x > b.x * scale && point.x < (b.x + b.width) * scale &&
            point.y > b.y * scale && point.y < (b.y + b.depth) * scale)) throughFurniture++;
        const bubble = nodes[i]!.bubble;
        const [x, y] = bubble.style.transform!.match(/-?[\d.]+(?=px)/g)!.map(Number) as [number, number];
        const right = x + bubble.offsetWidth;
        const bottom = y + bubble.offsetHeight;
        if (boxes.some((b) => x < b.right && right > b.left && y < b.bottom && bottom > b.top) ||
            x < 0 || y < 0 || right > plan.width * scale || bottom > plan.height * scale) overlaps++;
        boxes.push({ left: x, top: y, right, bottom });
      }
      if (pending.size === 0) break;
    }
    expect(pending.size).toBe(0);
  }
  expect(closest).toBeGreaterThan(30 * plan.figure * scale);
  expect(overlaps).toBe(0);
  expect(throughFurniture).toBe(0);
});
