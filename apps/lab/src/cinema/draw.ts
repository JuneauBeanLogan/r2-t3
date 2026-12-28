import { drawFlight } from "./flight.ts";
import { drawLaundry } from "./laundry.ts";
import { drawVoyage } from "./voyage.ts";
import { drawTitle } from "./title.ts";
import { drawGarden } from "./garden.ts";
import { drawBookshop } from "./bookshop.ts";
import { drawJourney } from "./journey.ts";
import type { Story } from "./story.ts";
import { FRAMES, type Brush } from "./shot.ts";

const artists = {
  voyage: drawVoyage, laundry: drawLaundry, flight: drawFlight,
  garden: drawGarden, bookshop: drawBookshop, title: drawTitle, journey: drawJourney,
};

/** Always draw a complete negative, including reflections, before moving
 * the camera. Both the live player and the encoder seek by frame number. */
export function camera(output: Brush, story: Story) {
  const { w, h, motion, x, close } = story;
  const pan = motion === "Pan left" ? -1 : motion === "Pan right" || motion === "Track" ? 1 : 0;
  const tilt = motion === "Tilt up" ? -1 : motion === "Tilt down" ? 1 : 0;
  const move = motion === "Push in" || motion === "Zoom in" ? 1 : motion === "Pull back" || motion === "Zoom out" ? -1 : 0;
  const canvas = !close && !pan && !tilt && !move ? null : typeof OffscreenCanvas === "function"
    ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = (canvas?.getContext("2d", { alpha: false, willReadFrequently: true }) as Brush | null) ?? output;
  const artist = artists[story.scene];
  return (frame: number) => {
    const t = frame / (FRAMES - 1);
    ctx.save();
    artist(ctx, { ...story, t });
    ctx.restore();
    if (canvas && ctx !== output) {
      const eased = t * t * (3 - 2 * t);
      const zoom = 1 + (close ? .22 : 0) + (pan || tilt ? .13 : 0) + (move ? .18 * (move > 0 ? eased : 1 - eased) : 0);
      const left = (w - w / zoom) * (pan ? .5 + pan * (eased - .5) : x);
      const top = (h - h / zoom) * (.5 + tilt * (eased - .5));
      output.drawImage(canvas, left, top, w / zoom, h / zoom, 0, 0, w, h);
    }
  };
}
