import { useSyncExternalStore } from "react";

/** Dot is the only bot with a wardrobe. The choice lives in this browser and applies everywhere Dot appears. */

export const DOT_SKIN_IDS = ["classic", "midnight", "gold", "tundra", "neon", "retro"] as const;

export type DotSkinId = (typeof DOT_SKIN_IDS)[number];

export interface DotSkin {
  name: string;
  shell: string;
  /** The side of the shell that faces away from the light. */
  shade: string;
  shine: string;
  /** The dark glass behind the eye. */
  lens: string;
  /** The eye itself: a ring with a dot in it. */
  ring: string;
  feet: string;
  /** The hover light under the shell. */
  glow: string;
  /** Color for the things that belong to Dot: desk mat, bubble, name tags. */
  accent: string;
  accentDeep: string;
  accentTint: string;
}

export const DOT_SKINS: Record<DotSkinId, DotSkin> = {
  classic: {
    name: "Classic",
    shell: "#2563eb",
    shade: "#1b4bbd",
    shine: "#7ea6ff",
    lens: "#0d1f4f",
    ring: "#ffffff",
    feet: "#1b4bbd",
    glow: "#2563eb",
    accent: "#2563eb",
    accentDeep: "#1b4bbd",
    accentTint: "#dfe8fb",
  },
  midnight: {
    name: "Midnight",
    shell: "#18181b",
    shade: "#050507",
    shine: "#5b5d68",
    lens: "#b6c4dd",
    ring: "#172137",
    feet: "#2b2c33",
    glow: "#8d94a5",
    accent: "#18181b",
    accentDeep: "#050507",
    accentTint: "#e3e4ea",
  },
  gold: {
    name: "Gold",
    shell: "#f59e0b",
    shade: "#d97706",
    shine: "#fde3a1",
    lens: "#4a2503",
    ring: "#fff3d1",
    feet: "#b45f06",
    glow: "#f59e0b",
    accent: "#d97706",
    accentDeep: "#a85a04",
    accentTint: "#faebcf",
  },
  tundra: {
    name: "Tundra",
    shell: "#0284c7",
    shade: "#02679c",
    shine: "#e6f6ff",
    lens: "#08324b",
    ring: "#f0faff",
    feet: "#475569",
    glow: "#38bdf8",
    accent: "#0284c7",
    accentDeep: "#02639a",
    accentTint: "#daeef9",
  },
  neon: {
    name: "Neon",
    shell: "#23272d",
    shade: "#14171b",
    shine: "#4a525c",
    lens: "#080c0e",
    ring: "#10b981",
    feet: "#14171b",
    glow: "#06b6d4",
    accent: "#10b981",
    accentDeep: "#047857",
    accentTint: "#d6f3ea",
  },
  retro: {
    name: "Retro",
    shell: "#f5efe0",
    shade: "#e0d4b8",
    shine: "#ffffff",
    lens: "#2a1a10",
    ring: "#f59e0b",
    feet: "#8a5a34",
    glow: "#c2560c",
    accent: "#c2560c",
    accentDeep: "#8f3d06",
    accentTint: "#f7ead3",
  },
};

const STORAGE_KEY = "r2-t3:dot-skin";
const listeners = new Set<() => void>();

function known(value: string | null): DotSkinId {
  return DOT_SKIN_IDS.find((id) => id === value) ?? "classic";
}

function stored(): DotSkinId {
  try {
    return known(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return "classic";
  }
}

let current = stored();

function wear(skin: DotSkinId): void {
  current = skin;
  const { accent, accentDeep, accentTint } = DOT_SKINS[skin];
  const { style } = document.documentElement;
  style.setProperty("--dot", accent);
  style.setProperty("--dot-deep", accentDeep);
  style.setProperty("--dot-tint", accentTint);
  for (const listener of listeners) listener();
}

wear(current);

// A change made in another window applies here too.
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY || event.key === null) wear(stored());
});

export function setDotSkin(skin: DotSkinId): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, skin);
  } catch {
    // Storage is off, for example in private browsing. The skin still holds until the page closes.
  }
  wear(skin);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDotSkin(): DotSkinId {
  return useSyncExternalStore(subscribe, () => current);
}
