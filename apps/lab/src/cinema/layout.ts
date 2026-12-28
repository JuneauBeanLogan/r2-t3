import type { Aspect } from "../flow/brief.ts";
import type { Point } from "../office/plan.ts";

/** Position the pull-down screen below the shelf on a phone and beside it
 * on a wider stage. Both the beam and the film share exactly these corners. */
export function aperture(width: number, height: number, lens: Point, aspect: Aspect) {
  const ratio = aspect === "9:16" ? 9 / 16 : 16 / 9;
  const across = width > height * 1.17;
  const top = across ? 60 : Math.min(height * .32, Math.max(80, lens.y + Math.min(78, height * .092)));
  const bottom = Math.max(66, Math.min(94, height * .119));
  const space = Math.max(1, height - top - bottom);
  const available = across ? Math.min(width - 48, lens.x - 62) : width - 30;
  const w = Math.max(1, Math.min(available, space * ratio, 1280));
  const h = w / ratio;
  const center = !across || lens.x > width / 2 + w / 2 + 32 ? width / 2
    : Math.max(w / 2 + 24, Math.min(width * .44, lens.x - 38 - w / 2));
  return { x: center - w / 2, y: top + (space - h) * (across ? .5 : .41), w, h };
}
