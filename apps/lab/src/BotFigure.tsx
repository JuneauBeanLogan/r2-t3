import { memo, type ReactNode } from "react";
import type { BotId } from "./bots.ts";
import { DOT_SKINS, useDotSkin, type DotSkinId } from "./dotSkins.ts";

/**
 * The four characters, each on a 48 x 60 artboard with feet on the bottom edge.
 * Flat shapes only: gradients and masks need ids, and those break when the first copy sits in a hidden tab.
 * `.body`, `.leg`, `.eyes-open`, and `.eyes-shut` are what the walking and blinking in styles.css move.
 */

/** A four-pointed spark, `size` from the middle to a tip. */
function spark(x: number, y: number, size: number): string {
  const inner = size * 0.16;
  const reach = size - inner;
  return `M${x} ${y - size}q${inner} ${reach} ${size} ${size}q${-reach} ${inner} ${-size} ${size}q${-inner} ${-reach} ${-size} ${-size}q${reach} ${-inner} ${size} ${-size}z`;
}

/** What each skin adds to the shell, drawn under the eye. The shell is a circle of 19 around 24, 24. */
const DOT_TRIM: Record<DotSkinId, ReactNode> = {
  classic: null,
  midnight: (
    <g fill="#f3f5fb">
      <path d={spark(13.5, 12.5, 3.6)} />
      <circle cx="8.6" cy="20.5" r=".9" />
      <circle cx="18.6" cy="8.2" r=".7" />
    </g>
  ),
  gold: (
    <>
      <path d="M8.7 28.5a16 16 0 0 0 5.6 8.2M12.2 28a12.6 12.6 0 0 0 4 6" stroke="#fde3a1" strokeWidth="1.1" strokeLinecap="round" fill="none" opacity=".8" />
      <ellipse cx="24" cy="1.6" rx="9" ry="2.3" fill="none" stroke="#f0a21a" strokeWidth="1.7" />
      <path d={spark(41, 7.5, 3.8)} fill="#fbc53d" />
    </>
  ),
  tundra: (
    <>
      <path d="M7.27 15a19 19 0 0 1 33.46 0l-5.2 3.4-4.6-4.2-5 4.6-5.3-3.8-5 3.9z" fill="#bae6fd" />
      <path d="M10.5 13.5a17 17 0 0 1 6.5-5.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </>
  ),
  neon: <circle cx="24" cy="24" r="18.4" fill="none" stroke="#06b6d4" strokeWidth="1.5" />,
  retro: (
    <>
      <path d="M8.88 35.5h30.24a19 19 0 0 1-1.96 2.2H10.84a19 19 0 0 1-1.96-2.2z" fill="#c2560c" />
      <path d="M10.84 37.7h26.32a19 19 0 0 1-2.32 1.9H13.16a19 19 0 0 1-2.32-1.9z" fill="#f59e0b" />
      <path d="M13.16 39.6h21.68a19 19 0 0 1-3.3 1.85H16.46a19 19 0 0 1-3.3-1.85z" fill="#7a3b12" />
      <circle cx="24" cy="24" r="18.6" fill="none" stroke="#c9b98f" strokeWidth=".9" />
    </>
  ),
};

/** Slate fur, in front of the shell. */
const FUR = [10.5, 15, 19.5, 24, 28.5, 33, 37.5];

/** An orb with one lit eye, hovering just off its feet. */
function Dot({ wearing }: { wearing?: DotSkinId }) {
  const current = useDotSkin();
  const id = wearing ?? current;
  const { shell, shade, shine, lens, ring, feet, glow } = DOT_SKINS[id];
  return (
    <>
      <rect className="leg leg-l" x="13.5" y="51.5" width="8.5" height="6.8" rx="3.4" fill={feet} />
      <rect className="leg leg-r" x="26" y="51.5" width="8.5" height="6.8" rx="3.4" fill={feet} />
      <g className="body">
        <path d="M14.5 47q9.5 3.6 19 0" stroke={glow} strokeWidth="1.9" strokeLinecap="round" fill="none" opacity=".6" />
        <circle cx="24" cy="24" r="19" fill={shell} />
        <path d="M37.435 10.565a19 19 0 0 1-26.87 26.87a21 21 0 0 0 26.87-26.87z" fill={shade} />
        <path d="M9.2 19.5a15.5 15.5 0 0 1 6.6-8.7" stroke={shine} strokeWidth="2.2" strokeLinecap="round" fill="none" />
        {DOT_TRIM[id]}
        <circle cx="25.5" cy="23" r="10.8" fill={lens} />
        <g className="eyes-open">
          {id === "neon" ? <circle cx="25.5" cy="23" r="7" fill="none" stroke="#06b6d4" strokeWidth="6" opacity=".35" /> : null}
          <circle cx="25.5" cy="23" r="7.1" fill="none" stroke={ring} strokeWidth="2.9" />
          <circle cx="25.5" cy="23" r="2.9" fill={ring} />
        </g>
        <path className="eyes-shut" d="M18.8 22q6.7 5 13.4 0" stroke={ring} strokeWidth="2.6" strokeLinecap="round" fill="none" />
        {id === "tundra" ? (
          <g>
            <g fill="#64748b">
              {FUR.map((x, index) => (
                <circle key={x} cx={x} cy={43 - Math.abs(index - 3) * 1.3} r="3.9" />
              ))}
            </g>
            <g fill="#94a3b8">
              {FUR.map((x, index) => (
                <circle key={x} cx={x - 0.7} cy={41.7 - Math.abs(index - 3) * 1.3} r="2.1" />
              ))}
            </g>
          </g>
        ) : null}
      </g>
    </>
  );
}

const CLAY = "#d97757";
const CLAY_SHADE = "#c25e3e";

/** Clawd, from the Claude Code terminal: one wide block, two stub arms, four stub legs, two dark pixels for eyes. */
function Clawd() {
  return (
    <g shapeRendering="crispEdges">
      <g className="leg leg-l" fill={CLAY_SHADE}>
        <rect x="7" y="50" width="4" height="9" />
        <rect x="30" y="50" width="4" height="9" />
      </g>
      <g className="leg leg-r" fill={CLAY_SHADE}>
        <rect x="14" y="50" width="4" height="9" />
        <rect x="37" y="50" width="4" height="9" />
      </g>
      <g className="body">
        <rect x="-4" y="34" width="56" height="7" fill={CLAY} />
        <rect x="-4" y="39" width="56" height="2" fill={CLAY_SHADE} />
        <rect x="3" y="21" width="42" height="30" fill={CLAY} />
        <rect x="3" y="47" width="42" height="4" fill={CLAY_SHADE} />
        <g className="eyes-open" fill="#2a1712">
          <rect x="10" y="28" width="5" height="9" />
          <rect x="33" y="28" width="5" height="9" />
        </g>
        <g className="eyes-shut" fill="#2a1712">
          <rect x="9" y="33" width="7" height="3" />
          <rect x="32" y="33" width="7" height="3" />
        </g>
      </g>
    </g>
  );
}

/** Eggbot: a satin egg with a black wrap-around visor, an antenna, and a small thruster between its feet. */
function Grokbot() {
  return (
    <>
      <g className="leg leg-l">
        <path d="M16.5 46v9" stroke="#8b939b" strokeWidth="5" />
        <rect x="11" y="53.5" width="10.5" height="5.5" rx="2.7" fill="#343a41" />
      </g>
      <g className="leg leg-r">
        <path d="M31.5 46v9" stroke="#8b939b" strokeWidth="5" />
        <rect x="26.5" y="53.5" width="10.5" height="5.5" rx="2.7" fill="#343a41" />
      </g>
      <g className="body">
        <ellipse cx="24" cy="54" rx="3.2" ry="2.2" fill="#34d9c3" opacity=".55" />
        <path d="M20.5 49h7l1.3 4h-9.6z" fill="#565d65" />
        <path d="M27.5 8l2.6-5" stroke="#7c848c" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="30.5" cy="2.2" r="2.1" fill="#19c3a6" />
        <path d="M24 6C34 6 41.5 20 41.5 32.5 41.5 43.5 34 50 24 50S6.5 43.5 6.5 32.5C6.5 20 14 6 24 6z" fill="#f6f7f8" />
        <path d="M29.66 7.56C36.7 11.54 41.5 22.5 41.5 32.5 41.5 43.5 34 50 24 50c-3 0-5.8-.6-8.2-1.7C28 49 36.5 42 36.5 31c0-10-3-18.5-6.84-23.44z" fill="#cfd5da" />
        <path d="M24 6C34 6 41.5 20 41.5 32.5 41.5 43.5 34 50 24 50S6.5 43.5 6.5 32.5C6.5 20 14 6 24 6z" fill="none" stroke="#77838f" strokeWidth="1.3" />
        <path d="M8.9 40.5q15.1 6 30.2 0" stroke="#9aa2aa" strokeWidth="1.5" fill="none" />
        <circle cx="24" cy="46.6" r="1.3" fill="#19c3a6" />
        <path d="M7.2 23.5c0-3 1.9-4.5 4.8-5.1 7.5-1.6 16.5-1.6 24 0 2.9.6 4.8 2.1 4.8 5.1v5c0 3.5-2.2 5.1-5.2 5.6-7.6 1.3-15.6 1.3-23.2 0-3-.5-5.2-2.1-5.2-5.6z" fill="#14171c" />
        <path d="M12.5 20.8c4.3-1 8.2-1.3 12.3-1.3l-2.3 3.3c-3.7.1-7.6.6-11.3 1.6-.4-1.9.1-3.2 1.3-3.6z" fill="#fff" opacity=".2" />
        <g className="eyes-open">
          <g fill="#19c3a6" opacity=".4">
            <rect x="13.8" y="21.8" width="7.4" height="10.4" rx="3.7" />
            <rect x="26.8" y="21.8" width="7.4" height="10.4" rx="3.7" />
          </g>
          <g fill="#7df5e3">
            <rect x="15.3" y="23.2" width="4.4" height="7.6" rx="2.2" />
            <rect x="28.3" y="23.2" width="4.4" height="7.6" rx="2.2" />
          </g>
        </g>
        <path className="eyes-shut" d="M14.7 27q2.8 2.6 5.6 0M27.7 27q2.8 2.6 5.6 0" stroke="#7df5e3" strokeWidth="1.9" strokeLinecap="round" fill="none" />
      </g>
    </>
  );
}

const PLUM = "#4b1b41";
const CORAL = "#fa9c8c";

/** Muse, mid-idea: rose beret over a plum bob, one hand on the hip and a spark over the other. */
function Muse() {
  return (
    <>
      <g stroke={PLUM} strokeWidth="4.5" strokeLinecap="round" fill="none">
        <path className="leg leg-l" d="M19 49v7.5h-1.6" />
        <path className="leg leg-r" d="M29 49v7.5h1.6" />
      </g>
      <g className="body">
        <g stroke="#73305f" strokeWidth="4" strokeLinecap="round" fill="none">
          <path d="M15.5 43.5c-4.5 1.5-5.9 4.1-2.9 6.7" />
          <path d="M33 43.5c5.5 0 8.5-3.5 9.3-8.5" />
        </g>
        <circle cx="42.6" cy="34" r="2.6" fill={CORAL} />
        <path d="M15.5 39.5C13.2 44 12 48 12 51q12 3.4 24 0c0-3-1.2-7-3.5-11.5z" fill="#5f2553" />
        <path d="M8 27C7 15.5 14 9.5 24 9.5S41 15.5 40 27c0 5-1.2 9-4 12H12C9.2 36 8 32 8 27z" fill={PLUM} />
        <path d="M14.6 39q9.4 4.6 18.8 0l.7 3.7q-10.1 5-20.2 0z" fill="#fbe9df" />
        <ellipse cx="24" cy="28.5" rx="12.6" ry="10.8" fill={CORAL} />
        <path d="M11.2 27.5C11.5 19.5 17 16 25 16.5c7 .4 11.3 4.3 11.7 10.3-5-.6-9.3-3-11.7-6.5-2.9 4-7.9 6.7-13.8 7.2z" fill={PLUM} />
        <path d="M25 3.4c0-1.8.8-2.9 2.4-3.3" stroke="#b8335f" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <path d="M9 17.5C5.5 10.5 12.5 3.5 24 3c11-.5 19.5 4.5 18.5 11-.5 3.4-5 3.6-10 2.9-7.5-1-13.5-.6-18 1.3-2.7 1.2-4.6 1.1-5.5-.7z" fill="#e0527c" />
        <path d="M42.5 14c-.5 3.4-5 3.6-10 2.9-7.5-1-13.5-.6-18 1.3-2.7 1.2-4.6 1.1-5.5-.7-.5-1-.8-2-.9-3 8-3.6 22-4.6 34.3-2.5.2.6.2 1.3.1 2z" fill="#b8335f" />
        <g fill="#f0727b">
          <ellipse cx="15.4" cy="34.2" rx="2.1" ry="1.3" />
          <ellipse cx="32.6" cy="34.2" rx="2.1" ry="1.3" />
        </g>
        <g className="eyes-open">
          <path d="M16 28.3l-2.1-1.3M32 28.3l2.1-1.3" stroke={PLUM} strokeWidth="1.4" strokeLinecap="round" />
          <ellipse cx="18.6" cy="30" rx="2.6" ry="3.7" fill="#3a1231" />
          <ellipse cx="29.4" cy="30" rx="2.6" ry="3.7" fill="#3a1231" />
          <circle cx="19.5" cy="28.5" r="1.1" fill="#fff" />
          <circle cx="30.3" cy="28.5" r="1.1" fill="#fff" />
        </g>
        <path className="eyes-shut" d="M15.8 30.5q2.8 2.5 5.6 0M26.6 30.5q2.8 2.5 5.6 0" stroke="#3a1231" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <path d="M21.2 34.5q2.8 1 5.6 0-.5 3.5-2.8 3.5t-2.8-3.5z" fill="#7a1f3d" />
        <path d={spark(44.5, 24.5, 6.2)} fill="#e9980a" />
      </g>
    </>
  );
}

/** `skin` previews one of Dot's skins without putting it on. The other three ignore it. */
export const BotFigure = memo(function BotFigure({ bot, asleep = false, skin }: { bot: BotId; asleep?: boolean; skin?: DotSkinId }) {
  return (
    <svg className="figure" viewBox="0 0 48 60" data-bot={bot} data-asleep={asleep} aria-hidden="true" focusable="false">
      {bot === "dot" ? <Dot wearing={skin} /> : bot === "claude" ? <Clawd /> : bot === "grokbot" ? <Grokbot /> : <Muse />}
    </svg>
  );
});
