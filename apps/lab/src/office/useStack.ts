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

  // Preserve an unsent scene, an active writer or an unread result. Once
  // reviewed, a prompt stays restorable while a new scene is being drafted.
  const { draft, pending, ticket } = director;
  const { brief, result } = draft;
  const source = result?.source;
  const resumeFlow = !!pending || !!ticket || (!!brief.idea.trim() &&
    (!source || brief.idea !== source.idea || brief.aspect !== source.aspect || brief.style !== source.style));

  // Opening the projector never starts a provider request.
  function develop(idea: string) {
    if (!resumeFlow) {
      director.update({ ...draft, brief: { ...brief, idea }, reviewing: false });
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
  return { pins, slot, open, close: () => open(null), equip, temporary, directing, director, develop, resume, resumeFlow };
}

export type PersonalStack = ReturnType<typeof useStack>;
