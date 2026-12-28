import { useLayoutEffect, useState } from "react";
import { place, readStack, type Pin } from "./stack.ts";
import { useDirector } from "../flow/useDirector.ts";

const STORAGE = "r2-t3:my-stack";

function load(demo: boolean) {
  try {
    return readStack(localStorage.getItem(STORAGE), demo);
  } catch {
    return readStack(null, demo);
  }
}

/** Both office views in the local simulator share these device preferences.
 * Merely opening the sample never saves its starter tools over a live setup. */
export function useStack(active: boolean, demo: boolean) {
  const [pins, setPins] = useState(() => load(demo));
  const [slot, setSlot] = useState<number | null>(null);
  const [temporary, setTemporary] = useState(false);
  const [directing, setDirecting] = useState(false);
  const director = useDirector(active && slot !== null && directing);

  function resume() {
    setSlot(Math.max(0, pins.indexOf("flow")));
    setDirecting(true);
  }

  useLayoutEffect(() => {
    if (!active) {
      setSlot(null);
      return;
    }
    // A direct link works even if the shelf has since been rearranged.
    const sync = (event?: HashChangeEvent) => {
      if (location.hash === "#flow") resume();
      else if (event?.oldURL.endsWith("#flow")) {
        setSlot(null);
        setDirecting(false);
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [active, pins]);

  function open(index: number | null, direct = false) {
    if (!direct && location.hash === "#flow") history.replaceState(null, "", "#office");
    setSlot(index);
    setDirecting(direct && index !== null && pins[index] === "flow");
  }

  // Talk can offer its unsent text to the director. The actual provider
  // request is always a separate gesture inside the projector. A new
  // idea never replaces a draft still being written or waiting for review.
  function develop(idea: string) {
    const { draft } = director;
    if (!director.ticket && !director.pending) {
      director.update({ ...draft, brief: { ...draft.brief, idea }, reviewing: false });
    }
    resume();
  }

  function equip(index: number, pin: Pin) {
    const next = place(pins, index, pin);
    setPins(next);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }
  return { pins, slot, open, close: () => open(null), equip, temporary, directing, director, develop, resume };
}

export type PersonalStack = ReturnType<typeof useStack>;
