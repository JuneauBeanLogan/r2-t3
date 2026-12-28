import { useId } from "react";
import type { Tab } from "./compass.ts";

// A glass lens over a compass rose. The ring catches light as it turns.
// Keep the perimeter still so that touch and focus targets never move.
export function Lens({ unread }: { unread?: boolean }) {
  const id = useId();
  return (
    <svg className="lens" width="64" height="64" viewBox="-36 -36 72 72" aria-hidden="true">
      <defs>
        <radialGradient id={id + "glass"} cx=".42" cy=".3" r=".72">
          <stop stopColor="#599998" />
          <stop offset=".38" stopColor="#175164" />
          <stop offset=".68" stopColor="#082638" />
          <stop offset=".86" stopColor="#0d3944" />
          <stop offset="1" stopColor="#60cbb9" />
        </radialGradient>
        <linearGradient id={id + "ring"} x2=".63" y2="1">
          <stop stopColor="#dafff5" />
          <stop offset=".48" stopColor="#19576a" />
          <stop offset=".75" stopColor="#6398ba" />
          <stop offset="1" stopColor="#cefff4" />
        </linearGradient>
        <radialGradient id={id + "shine"} cx=".32" cy=".18" r=".68">
          <stop stopColor="#edfffc" stopOpacity=".6" />
          <stop offset="1" stopColor="#8fdfe9" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="31" fill="#061827" stroke={`url(#${id}ring)`} />
      <g className="lens-outer">
        <circle r="28" fill="none" stroke="#90efda" strokeWidth="2.5" pathLength="100" strokeDasharray=".5 2" opacity=".66" />
        <path d="M-30 0 A30 30 0 0 1 0 -30" stroke="#c7ffea" fill="none" strokeWidth="1.8" />
      </g>
      <circle r="24" fill={`url(#${id}glass)`} stroke="#93ffdf" strokeWidth=".7" />
      <path d="M-21-3C-16-30 17-27 22-3Q7-13-21-3" fill={`url(#${id}shine)`} />
      <g className="lens-star" fill="#e4fff7">
        <path d="M0-18C1-4 4-1 16 0 4 1 1 4 0 18-1 4-4 1-16 0-4-1-1-4 0-18" />
        <circle cx="10.5" cy="-9.5" r="1.8" fill="#ffd18c" />
        <circle cx="-8" cy="8" r="1" />
      </g>
      <circle className="lens-glint" cx="-21" cy="-21" r="2" fill="#fff" />
      {unread && <circle cx="24" cy="-22" r="6" fill="#ffb977" stroke="#061120" strokeWidth="2" />}
    </svg>
  );
}

export function ViewMark({ view }: { view: Tab }) {
  return (
    <svg className="view-mark" viewBox="-20 -20 40 40" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      {view === "office" && <>
        <path d="M-15 9-4-9 7 9M2 0l4-6 9 15M-9 0l3-1 2 2 4-3M-11 12Q0 10 11 12" />
        <path d="m8-16 1.4 4.6L14-10l-4.6 1.4L8-4 6.6-8.6 2-10l4.6-1.4Z" stroke="none" fill="var(--amber)" />
      </>}
      {view === "talk" && [-3,-2,-1,0,1,2,3].map((i) => {
        const h = [2,6,12,7,10,4,2][i + 3]!;
        return <path key={i} d={`M${4*i} ${-h}v${2*h}`} strokeWidth="2.4" />;
      })}
      {view === "activity" && <>
        <circle r="12" strokeDasharray="19 6 21 9" opacity=".48" />
        <path d="M-16 1h8l4-11L1 9l4-12 3 4h7" />
        <circle cx="15" cy="1" r="2.2" fill="var(--amber)" stroke="none" />
      </>}
      {view === "threads" && <>
        <path d="M-13-9c12 0 15 18 26 18M-13 0C-1 0-1-9 13-9M-13 9C-1 9 1 0 13 0" />
        <circle cx="-13" cy="0" r="2" fill="var(--amber)" stroke="none" />
      </>}
    </svg>
  );
}
