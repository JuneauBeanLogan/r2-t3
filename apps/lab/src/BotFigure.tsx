import type { ReactNode } from "react";
import type { BotId } from "./bots.ts";

/**
 * The four characters, each on a 48 x 60 artboard with feet on the bottom edge.
 * Every one has its own outline, so they can be told apart without color.
 */

function Eyes({ x, y, gap, color = "#fff" }: { x: number; y: number; gap: number; color?: string }) {
  return (
    <>
      <g className="eyes-open" fill={color}>
        <rect x={x - gap / 2 - 2} y={y - 3.5} width="4" height="7" rx="2" />
        <rect x={x + gap / 2 - 2} y={y - 3.5} width="4" height="7" rx="2" />
      </g>
      <g className="eyes-shut" stroke={color} strokeWidth="1.8" strokeLinecap="round" fill="none">
        <path d={`M${x - gap / 2 - 2.6} ${y}q2.6 2.4 5.2 0`} />
        <path d={`M${x + gap / 2 - 2.6} ${y}q2.6 2.4 5.2 0`} />
      </g>
    </>
  );
}

function Legs({ left, right, top }: { left: number; right: number; top: number }) {
  return (
    <g stroke="var(--bot-deep)" strokeWidth="4.5" strokeLinecap="round" fill="none">
      <path className="leg leg-l" d={`M${left} ${top}V56.5h-1.6`} />
      <path className="leg leg-r" d={`M${right} ${top}V56.5h1.6`} />
    </g>
  );
}

const FIGURES: Record<BotId, ReactNode> = {
  // A drafting compass: round head, two pointed legs, and the small bow that holds them.
  dot: (
    <>
      <g className="leg leg-l">
        <path d="M23 36 15.5 54" stroke="var(--bot-deep)" strokeWidth="4" strokeLinecap="round" />
        <path d="M15.6 53.6 14 58.4" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <g className="leg leg-r">
        <path d="M25 36 32.5 54" stroke="var(--bot-deep)" strokeWidth="4" strokeLinecap="round" />
        <path d="M32.4 53.6 34 58.4" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <g className="body">
        <path d="M17.5 47q6.5-3.6 13 0" stroke="var(--bot-deep)" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <rect x="21" y="1" width="6" height="8" rx="2.4" fill="var(--bot-deep)" />
        <circle cx="24" cy="21.5" r="15.5" fill="var(--bot)" />
        <circle cx="24" cy="37" r="3.6" fill="var(--bot-deep)" />
        <g className="eyes-open">
          <circle cx="24" cy="21" r="7.4" fill="#fff" />
          <circle cx="24.8" cy="21.4" r="3.3" fill="var(--ink)" />
        </g>
        <path className="eyes-shut" d="M17.5 21q6.5 5 13 0" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      </g>
    </>
  ),
  // A notebook with a spark for a bright idea.
  claude: (
    <>
      <Legs left={18} right={31} top={46} />
      <g className="body">
        <g stroke="var(--bot-deep)" strokeWidth="2.4" strokeLinecap="round">
          <path d="M25 1.4v10.2M20 6.5h10M21.5 3l7 7M28.5 3l-7 7" />
        </g>
        <path d="M31 45v7.5l-2.6-2.2-2.6 2.2V45z" fill="var(--ink)" />
        <rect x="9" y="15" width="32" height="33" rx="6" fill="#fff" stroke="var(--bot-deep)" strokeWidth="1" />
        <path d="M14 14h20a4 4 0 0 1 4 4v25a4 4 0 0 1-4 4H14a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6z" fill="var(--bot)" />
        <path d="M14 14v33a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6z" fill="var(--bot-deep)" />
        <Eyes x={26} y={28} gap={11} />
        <path d="M23 35.6q3 2.2 6 0" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      </g>
    </>
  ),
  // A small rocket with a wide visor.
  grokbot: (
    <>
      <Legs left={18.5} right={29.5} top={46} />
      <g className="body">
        <path d="M11.5 31 4.5 42.5q-.9 1.6-.4 3.4l.9 2.6 7-3.4zM36.5 31l7 11.5q.9 1.6.4 3.4l-.9 2.6-7-3.4z" fill="var(--bot-deep)" />
        <path d="M24 1c8.6 5.4 13 14 13 24.5V43a5 5 0 0 1-5 5H16a5 5 0 0 1-5-5V25.5C11 15 15.4 6.4 24 1z" fill="var(--bot)" />
        <path d="M24 1c3.2 2 5.8 4.5 7.8 7.4q-7.8 3-15.6 0C18.2 5.5 20.8 3 24 1z" fill="var(--bot-deep)" />
        <rect x="13" y="18" width="22" height="13.5" rx="6.7" fill="var(--ink)" />
        <Eyes x={24} y={24.8} gap={9} color="#c9f4e6" />
        <path d="M17 39.5h14" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".75" />
      </g>
    </>
  ),
  // A painter's palette with a brush tucked behind the ear.
  muse: (
    <>
      <Legs left={18} right={29} top={44} />
      <g className="body">
        <path d="m33 17 8.5-13" stroke="#b98c55" strokeWidth="3" strokeLinecap="round" />
        <path d="M40.2 6 44.5.8q1.6 3.6-1 7z" fill="var(--ink)" />
        <path
          d="M23 12.5c12 0 21 6.8 21 16.7 0 5.6-3.6 8.3-7.6 8.3-3 0-4.7 1.3-4.7 4 0 4.6-4.4 6.5-9.7 6.5C10.5 48 3.5 40 3.5 30.3 3.5 19.7 12 12.5 23 12.5z"
          fill="var(--bot)"
        />
        <circle cx="13" cy="21.5" r="2.9" fill="#f4c552" />
        <circle cx="21.5" cy="17.8" r="2.9" fill="#fff" />
        <circle cx="30.5" cy="18.8" r="2.9" fill="#9fd3e6" />
        <Eyes x={20} y={30} gap={11} />
        <path d="M16.8 37.2q3.2 3 6.4 0" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      </g>
    </>
  ),
};

export function BotFigure({ bot, asleep = false }: { bot: BotId; asleep?: boolean }) {
  return (
    <svg className="figure" viewBox="0 0 48 60" data-bot={bot} data-asleep={asleep} aria-hidden="true" focusable="false">
      {FIGURES[bot]}
    </svg>
  );
}
