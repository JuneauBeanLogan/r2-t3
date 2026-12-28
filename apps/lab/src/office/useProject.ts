import { useEffect, useMemo, useRef, useState } from "react";
import type { Lab } from "../useLab.ts";
import {
  advance, available, begin, castProject, STEP_MS, without,
  type Assignment, type Model, type Project, type Run,
} from "./projects.ts";

const SHELF = "r2-t3:keepsakes";
const MODELS: Model[] = ["rocket", "garden", "print", "note"];

function readShelf(): Model[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(SHELF) ?? "[]");
    return Array.isArray(stored) ? MODELS.filter((item) => stored.includes(item)) : [];
  } catch {
    return [];
  }
}

// Only the browser-local simulator stages a project. The shelf remembers
// which miniatures to display, never a prompt, task, agent or T3 record.
export function useProject(lab: Lab, watching: boolean) {
  const [queue, setQueue] = useState<Run[]>([]);
  const [shelf, setShelf] = useState(() => lab.link === "local" ? readShelf() : []);
  const [visible, setVisible] = useState(!document.hidden);
  const run = queue[0] ?? null;
  const cast = useMemo(() => run ? castProject(lab.bots, run) : lab.bots, [lab.bots, run]);
  const clock = useRef({ step: -1, orders: [] as Assignment[], elapsed: 0 });
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (!run) {
      clock.current = { step: -1, orders: [], elapsed: 0 };
      return;
    }
    if (!watching || !visible || run.paused) return;
    if (clock.current.step !== run.step || clock.current.orders !== run.orders) {
      clock.current = { step: run.step, orders: run.orders, elapsed: 0 };
    }
    const started = performance.now();
    const timer = window.setTimeout(() => {
      const next = advance(run);
      if (!next) setShelf((items) => items.includes(run.project) ? items : [...items, run.project]);
      setQueue((all) => next ? [next, ...all.slice(1)] : all.slice(1));
    }, STEP_MS[run.step] - clock.current.elapsed);
    return () => {
      clock.current.elapsed += performance.now() - started;
      window.clearTimeout(timer);
    };
  }, [watching, visible, run]);

  useEffect(() => {
    if (lab.link !== "local" || !shelf.length) return;
    try {
      localStorage.setItem(SHELF, JSON.stringify(shelf));
    } catch {
      // The room also works in a private session with storage disabled.
    }
  }, [shelf, lab.link]);

  if (lab.link !== "local") return { studio: lab, show: undefined };
  const studio: Lab = {
    ...lab,
    bots: cast,
    async setPaused(bot, paused) {
      await lab.setPaused(bot, paused);
      if (paused) setQueue((all) => all.flatMap((item) => without(item, bot) ?? []));
    },
  };
  function enqueue(request: Project | Assignment[]) {
    const next = begin(lab.bots, request);
    if (next) setQueue((all) => [...all, next]);
  }
  // Conversation receipts keep the original batch reference. Watching one
  // focuses its scene or plays it again, with no second nudge or bus write.
  function watch(orders: Assignment[]) {
    const existing = queue.find((item) => item.orders === orders);
    if (existing) {
      if (existing !== run) setQueue((all) => [existing, ...all.filter((item) => item !== existing)]);
      return null;
    }
    let replay = begin(lab.bots, orders);
    for (const bot of lab.bots) {
      if (replay && bot.mood === "paused") replay = without(replay, bot.id);
    }
    if (!replay) return orders[0]?.bot ?? null;
    const scene = replay;
    setQueue((all) => [scene, ...all]);
    return null;
  }
  const show = {
    run,
    shelf,
    frozen: !watching || !visible,
    pending: Math.max(queue.length - 1, 0),
    available: available(lab.bots).length > 0,
    start: enqueue,
    watch,
    toggle: () => setQueue(([current, ...rest]) => current ? [{ ...current, paused: !current.paused }, ...rest] : []),
    stop: () => setQueue((all) => all.slice(1)),
  };
  return { studio, show };
}

export type Show = NonNullable<ReturnType<typeof useProject>["show"]>;
