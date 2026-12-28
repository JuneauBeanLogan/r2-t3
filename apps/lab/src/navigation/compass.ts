export const VIEWS = { office: "The Office", talk: "Talk to R2-T3", activity: "Activity", threads: "Threads" };
export type Tab = keyof typeof VIEWS;

export function bearing(index: number, count: number) {
  return count === 2 ? 15 + index * 60 : index * 90 / (count - 1);
}

// Positive x points in from the right edge. The entire wedge is usable,
// including the short strokes a thumb can make without stretching.
export function pointedView(tabs: readonly Tab[], x: number, y: number): Tab | undefined {
  const distance = Math.hypot(x, y);
  if (!Number.isFinite(distance) || distance < 45 || distance > 248) return;
  const degrees = Math.atan2(y, x) * 180 / Math.PI;
  if (degrees < -14 || degrees > 104) return;
  let nearest = 0;
  for (let i = 1; i < tabs.length; i++) {
    if (Math.abs(degrees - bearing(i, tabs.length)) < Math.abs(degrees - bearing(nearest, tabs.length))) nearest = i;
  }
  return tabs[nearest];
}
