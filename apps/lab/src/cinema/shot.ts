import type { Style } from "../flow/brief.ts";
import type { framing } from "../flow/framing.ts";

export type Brush = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const FPS = 24;
export const SECONDS = 6;
export const FRAMES = FPS * SECONDS;
type Camera = NonNullable<ReturnType<typeof framing>>;

/** Logical canvas coordinates. t is the fraction of the six-second shot, x is framing. */
export interface Shot {
  w: number;
  h: number;
  t: number;
  x: number;
  y?: Camera["y"];
  angle?: Camera["angle"];
  motion?: Camera["movement"];
  style: Style;
  night: boolean;
  stars: boolean;
  aurora: boolean;
  cat: boolean;
  color: string;
  seed: number;
}
