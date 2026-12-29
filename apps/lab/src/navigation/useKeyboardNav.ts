import { useEffect } from "react";
import type { LabState } from "@r2-t3/shared";
import type { Tab } from "./compass.ts";

const routes = [
  { key: "1", tab: "office", label: "Office" },
  { key: "2", tab: "threads", label: "Threads" },
  { key: "3", tab: "activity", label: "Activity" },
  { key: "4", tab: "talk", label: "Talk" },
] as const;

export function availableRoutes(tabs: readonly Tab[], mode: LabState["mode"]) {
  return routes.filter(({ tab }) => tabs.includes(tab) && (tab !== "talk" || mode === "simulator"));
}

type Key = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "repeat" | "isComposing" | "defaultPrevented">;

export function shortcut(event: Key, tabs: readonly Tab[], mode: LabState["mode"],
  focus: Element | null, modal: "other" | "guide" | null) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey ||
      event.altKey || modal === "other" || focus?.closest("input, textarea, select, [contenteditable]")) return;
  // Shift is needed for the question mark on many keyboards.
  if (event.key === "?") return "guide";
  if (!modal) return availableRoutes(tabs, mode).find(route => route.key === event.key)?.tab;
}

export function useKeyboardNav(tabs: readonly Tab[], mode: LabState["mode"], select: (tab: Tab) => void,
  openGuide: () => void) {
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (!/^[1-4?]$/.test(event.key)) return;
      const guide = document.querySelector<HTMLDialogElement>("dialog.beta-guide[open]");
      const other = document.querySelector("dialog[open]:not(.beta-guide)");
      const action = shortcut(event, tabs, mode, document.activeElement, other ? "other" : guide ? "guide" : null);
      if (!action) return;
      event.preventDefault();
      if (action !== "guide") select(action);
      else if (guide) guide.close();
      else openGuide();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [tabs, mode, select, openGuide]);
}
