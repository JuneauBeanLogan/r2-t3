import { useLayoutEffect, useState } from "react";
import { place, readStack, type Pin } from "./stack.ts";
import { blank } from "../flow/draft.ts";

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
  const [draft, setDraft] = useState(blank);

  useLayoutEffect(() => {
    if (!active) {
      setSlot(null);
      return;
    }
    // A direct link works even if the shelf has since been rearranged.
    const sync = () => {
      if (location.hash === "#flow") {
        setSlot(Math.max(0, pins.indexOf("flow")));
        setDirecting(true);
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
  // request is always a separate gesture inside the projector.
  function develop(idea: string) {
    setDraft((current) => ({ ...current, brief: { ...current.brief, idea }, reviewing: false }));
    setSlot(Math.max(0, pins.indexOf("flow")));
    setDirecting(true);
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
  return { pins, slot, open, close: () => open(null), equip, temporary, directing, draft, setDraft, develop };
}

export type PersonalStack = ReturnType<typeof useStack>;
