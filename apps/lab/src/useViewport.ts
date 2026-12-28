import { useEffect } from "react";

/**
 * Keeps the app exactly as tall as the visible screen. iOS slides its keyboard over the page
 * without resizing it, which would otherwise hide the message field.
 */
export function useViewport(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const update = () => {
      // A pinch zoom also shrinks the visual viewport. Leave the layout alone then.
      if (viewport.scale > 1.01) return;
      const keyboard = window.innerHeight - viewport.height > 140;
      root.style.setProperty("--app-top", `${viewport.offsetTop}px`);
      root.style.setProperty("--app-height", keyboard ? `${viewport.height}px` : "100dvh");
      root.dataset.keyboard = keyboard ? "open" : "closed";
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
}
