import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Lab } from "../useLab.ts";
import {
  advance, available, begin, castProject, STEP_MS, without,
  type Assignment, type Model, type Project, type Run,
} from "./projects.ts";

const SHELF = "r2-t3:keepsakes";
const MODELS: Model[] = ["rocket", "garden", "print", "film", "note"];

function readShelf(): Model[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(SHELF) ?? "[]");
    return Array.isArray(stored) ? Array.from(new Set<Model>(stored.filter((item) => MODELS.includes(item)))) : [];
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
  const first = queue[0] ?? null;
  // The queue owns the orders. Pausing a character changes who can act,
  // never which prompts will play. Only unassigned helpers can sit out.
  const { run, waitingFor } = useMemo(() => {
    let ready = first;
    if (first) {
      for (const bot of lab.bots) {
        if (bot.mood !== "paused" || !ready?.crew.includes(bot.id)) continue;
        if (ready.crew.length === 1 || first.orders.some((order) => order.bot === bot.id)) {
          return { run: { ...first, paused: true }, waitingFor: bot.id };
        }
        ready = without(ready, bot.id);
      }
    }
    return { run: ready, waitingFor: null };
  }, [first, lab.bots]);
  const cast = useMemo(() => run ? castProject(lab.bots, run) : lab.bots, [lab.bots, run]);
  const [clocks] = useState(() => new WeakMap<Assignment[], number>());
  const [elapsed, setElapsed] = useState(0);
  const duration = !first ? 0 : first.project === "film" && first.step === 4 ? 8200 : STEP_MS[first.step];
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useLayoutEffect(() => {
    const offset = first ? clocks.get(first.orders) ?? 0 : 0;
    setElapsed(offset);
    if (!watching || !visible || !first || first.paused || waitingFor) return;
    const started = performance.now();
    let finished = false;
    const timer = window.setTimeout(() => {
      finished = true;
      clocks.delete(first.orders);
      const next = advance(first);
      if (!next) setShelf((items) => [...items.filter((item) => item !== first.project), first.project]);
      setQueue((all) => all[0] !== first ? all : next ? [next, ...all.slice(1)] : all.slice(1));
    }, duration - offset);
    return () => {
      if (!finished) clocks.set(first.orders, offset + performance.now() - started);
      window.clearTimeout(timer);
    };
  }, [watching, visible, first, waitingFor, clocks, duration]);

  useEffect(() => {
    if (lab.link !== "local" || !shelf.length) return;
    try {
      localStorage.setItem(SHELF, JSON.stringify(shelf));
    } catch {
      // The room also works in a private session with storage disabled.
    }
  }, [shelf, lab.link]);

  if (lab.link !== "local") return { studio: lab, show: undefined };
  const studio: Lab = { ...lab, bots: cast };
  function enqueue(request: Project | Assignment[], slot?: number) {
    const next = begin(lab.bots, request);
    if (next && slot !== undefined) next.slot = slot;
    if (next) setQueue((all) => [...all, next]);
  }
  // Conversation receipts keep the original batch reference. Watching one
  // focuses its scene or plays it again, with no second nudge or bus write.
  function watch(orders: Assignment[]) {
    const existing = queue.find((item) => item.orders === orders);
    if (existing) {
      if (existing !== first) setQueue((all) => [existing, ...all.filter((item) => item !== existing)]);
      return null;
    }
    const replay = begin(lab.bots, orders);
    if (!replay) return orders[0]?.bot ?? null;
    clocks.delete(orders);
    setQueue((all) => [replay, ...all]);
    return null;
  }
  const show = {
    run,
    elapsed,
    duration,
    waitingFor,
    shelf,
    frozen: !watching || !visible,
    pending: Math.max(queue.length - 1, 0),
    available: available(lab.bots).length > 0,
    start: enqueue,
    replay: (model: Model) => {
      const bot = available(lab.bots)[0];
      if (bot) enqueue(model === "note" ? [{ bot, text: "Fold a paper plane" }] : model);
    },
    watch,
    toggle: () => setQueue(([current, ...rest]) => current ? [{ ...current, paused: !current.paused }, ...rest] : []),
    stop: () => setQueue((all) => all.slice(1)),
  };
  return { studio, show };
}

export type Show = NonNullable<ReturnType<typeof useProject>["show"]>;
