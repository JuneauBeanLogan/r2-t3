import { useId } from "react";
import type { Plan, Point } from "./plan.ts";
import type { Step } from "./projects.ts";
import "./film.css";

// An illustrated film cell. The same artwork lives on a strip on the table,
// on the screen, and in the souvenir. Only the projected copy moves.
function NightSail({ captain, playing }: { captain: boolean; playing?: boolean }) {
  const sky = useId();
  return (
    <svg width="160" height="86" viewBox="0 0 160 86" overflow="hidden" aria-hidden="true">
      <defs>
        <linearGradient id={sky} x2="0" y2="1">
          <stop stopColor="#142658" /><stop offset=".58" stopColor="#9766ad" />
          <stop offset="1" stopColor="#ffb378" />
        </linearGradient>
      </defs>
      <rect width="160" height="58" fill={`url(#${sky})`} />
      <g fill="#fff9c1">
        <circle cx="125" cy="23" r="13" />
        <path d="M22 13l1 4 4 1-4 1-1 4-1-4-4-1 4-1zm65 12 1 3 3 1-3 1-1 3-1-3-3-1 3-1z" />
        <path d="M6 7h2M54 16h2M65 8h2M98 15h2M140 6h2M150 26h2M36 33h2" stroke="#fff9c1" strokeWidth="2" />
      </g>
      <path className="sail-comet" d="M78 10 62 20" stroke="#fffbdf" strokeWidth="1.8" strokeLinecap="round" opacity="0" />
      <path d="M0 45 20 35 30 45 45 39 71 54 105 49 121 52 146 38 160 40V64H0Z" fill="#5e508b" />
      <path d="m0 40 27 12 25 5 35 1 41-3 32-12v21H0" fill="#2b315d" />
      <path fill="#236191" d="M0 55q13-4 28 0t29 0 30 0 29 0 28 0 26 0V86H0Z" />
      <path d="M120 57h13m-17 4h12m-4 5h12m-25 6h16m-9 7h21" stroke="#ffce91" strokeWidth="2.5" strokeLinecap="round" />
      <g className={playing ? "sail-crossing" : ""}>
        <g className={playing ? "sail-rock" : ""} stroke="#54334b" strokeLinejoin="round">
          <path d="M77 64V18" strokeWidth="2.5" />
          <path d="M78 19Q94 34 101 50L79 48Z" strokeWidth="1.4" fill="#fff2c5" />
          <path d="M82 28l2 16 10 2Z" stroke="none" fill="#ffb76f" />
          <path d="M76 19q-6-6-14-2l-4 6q8-4 18 0" fill="#ff6956" />
          {captain && (
            <g transform="translate(62 48)">
              <path d="m-9-2 1-9 6 5h4l6-5 1 9Q14 12 0 12T-9-2" strokeWidth="1.5" fill="#ffad55" />
              <path d="M-9 4q5 1 9-2 4 3 9 2Q9 11 0 11T-9 4" stroke="none" fill="#fff2ca" />
              <path d="M-3 0v2M5 0v2" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M0 5h3L1 7Z" />
            </g>
          )}
          <path d="M42 55q30 7 66-2l-13 15H53Z" fill="#f36548" strokeWidth="1.8" />
          <path d="M47 60q24 7 55-1" stroke="#ffde8a" strokeWidth="3" fill="none" />
          <circle cx="57" cy="61" r="5" stroke="#fff2cf" strokeWidth="2" fill="#c7503d" />
        </g>
      </g>
      <path className="sail-tide" d="M-38 68q10-5 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0V90H-38Z"
        stroke="#8be8dc" strokeWidth="2" fill="#113962" />
      <path d="M16 77h20m52-4h14m37 6h10m-100 2h15" stroke="#509eb7" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function FilmStill({ step = 4 }: { step?: Step }) {
  return (
    <g className="model film" transform="translate(-35 -46)">
      <rect width="70" height="46" rx="3" fill="#1d283b" stroke="#ffda8e" strokeWidth="1.5" />
      <g transform="translate(3 6) scale(.4)"><NightSail captain={step >= 2} /></g>
      <path d="M5 3h62M5 43h62" stroke="#ffebc1" strokeWidth="2" strokeDasharray="4 3" />
    </g>
  );
}

/** This is a local drawing. No prompt or frame is sent to a video service. */
export function Screening({ plan, source }: { plan: Plan; source?: Point }) {
  const wide = plan.id === "wide";
  const scale = wide ? 1.76 : .78;
  const x = plan.table.x - 80 * scale;
  const y = plan.wall + (wide ? 16 : 33 + (plan.height - 480) * .15);
  const lens = source ?? { x: plan.table.x, y: plan.table.y - 45 * plan.furniture };
  return (
    <g className="screening">
      <path className="film-beam" d={`M${lens.x} ${lens.y}L${x} ${y + 86 * scale}V${y}h${160 * scale}v${86 * scale}Z`}
        fill="#fff3ba" fillOpacity=".21" />
      <g transform={`translate(${x} ${y}) scale(${scale})`}>
        <g className="film-screen">
          <rect x="-5" y="-5" width="170" height="96" rx="5" fill="#2e233a" stroke="#ffdc99" strokeWidth="2" />
          <NightSail captain playing />
          <path d="M-6 90h172" strokeWidth="4" strokeLinecap="round" stroke="#ffdda3" />
        </g>
      </g>
    </g>
  );
}
