import { useLayoutEffect, useState } from "react";
import { place, readStack, type Pin } from "./stack.ts";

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

  useLayoutEffect(() => {
    if (!active) setSlot(null);
  }, [active]);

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
  return { pins, slot, open: setSlot, close: () => setSlot(null), equip, temporary };
}

export type PersonalStack = ReturnType<typeof useStack>;
