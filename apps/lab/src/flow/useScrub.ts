import { useRef, type PointerEvent } from "react";

type Stroke = PointerEvent<HTMLDivElement>;

// Shared by the lens and film. Both keep ordinary buttons for taps,
// keyboard and assistive tech. A slide is only a preview until release.
export function useScrub<T>(items: readonly T[], preview: (item?: T) => void, select: (item: T) => void) {
  const pointer = useRef<number | null>(null);

  function underFinger(event: Stroke) {
    const { left, top, bottom, width } = event.currentTarget.getBoundingClientRect();
    if (event.clientY < top - 20 || event.clientY > bottom + 20) return;
    return items[Math.floor((event.clientX - left) / width * items.length)];
  }

  function reset(event: Stroke) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    preview();
  }

  return {
    onPointerDown(event: Stroke) {
      if (!event.isPrimary || event.button !== 0) return;
      pointer.current = event.pointerId;
      event.currentTarget.setPointerCapture(event.pointerId);
      preview(underFinger(event));
    },
    onPointerMove(event: Stroke) {
      if (pointer.current === event.pointerId) preview(underFinger(event));
    },
    onPointerUp(event: Stroke) {
      if (event.pointerId !== pointer.current) return;
      const item = underFinger(event);
      reset(event);
      if (item !== undefined) select(item);
    },
    onPointerCancel: reset,
    onLostPointerCapture: reset,
  };
}
