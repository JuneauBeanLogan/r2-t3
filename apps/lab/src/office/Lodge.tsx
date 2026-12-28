import { memo, useEffect, useState, type CSSProperties } from "react";
import type { Plan } from "./plan.ts";
import { Sky } from "./Sky.tsx";

// Each concurrently mounted room owns its light sources. An inactive
// studio can keep its animation clock while a sample occupies the screen.
export function lightSources(id: string) {
  return Object.fromEntries(["oak", "floor", "ray", "glow", "pool", "edge"].map((key) =>
    ["--r2-" + key, "url(#" + id + "-" + key + ")"],
  )) as CSSProperties;
}

export const Lighting = memo(function Lighting({ id }: { id: string }) {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute" }}>
      <defs>
        <linearGradient id={id + "-oak"} x1="0" y1="0" x2=".25" y2="1">
          <stop stopColor="#ffdb9f" />
          <stop offset=".5" stopColor="#dfa16f" />
          <stop offset="1" stopColor="#f4be81" />
        </linearGradient>
        <linearGradient id={id + "-floor"} x2="0" y2="1">
          <stop stopColor="var(--back)" />
          <stop offset=".25" stopColor="var(--plank)" />
          <stop offset="1" stopColor="var(--front)" />
        </linearGradient>
        <linearGradient id={id + "-ray"} x2="0" y2="1">
          <stop stopColor="var(--sky-light)" stopOpacity=".38" />
          <stop offset="1" stopColor="var(--sky-light)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id + "-glow"}>
          <stop stopColor="#fff4b5" stopOpacity=".94" />
          <stop offset=".25" stopColor="#ffc869" stopOpacity=".54" />
          <stop offset="1" stopColor="#ff982e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + "-pool"}>
          <stop stopColor="#ffd98d" stopOpacity=".95" />
          <stop offset=".55" stopColor="#ffaf59" stopOpacity=".46" />
          <stop offset="1" stopColor="#e97632" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + "-edge"}>
          <stop offset=".55" stopColor="#291f3a" stopOpacity="0" />
          <stop offset="1" stopColor="#231934" stopOpacity=".24" />
        </radialGradient>
      </defs>
    </svg>
  );
});

export function Floorboards({ plan }: { plan: Plan }) {
  const { width, height, wall, furniture: f } = plan;
  const span = plan.id === "tall" ? 25 : 39;
  const length = 5.7 * span;
  const rows = Math.ceil((height - wall) / span);
  return (
    <>
      <rect width={width} height={height} fill="var(--r2-floor)" />
      {Array.from({ length: rows }, (_, i) => (
        <g key={i} transform={`translate(0 ${i * span + wall})`}>
          <path d={`M0 0H${width}v${span}H0z`} fill={i % 2 ? "#ffde9e" : "#321835"} opacity={i % 3 ? ".045" : ".08"} />
          <path d={`M0 0H${width}`} stroke="#412536" opacity=".38" />
          <path d={`M0 1H${width}`} stroke="#ffcf93" opacity=".2" />
          {Array.from({ length: Math.ceil(width / length) + 1 }, (_, j) => (
            <g key={j} transform={`translate(${length * (j - ((i * 3) % 7) / 7)} 0)`} fill="none" stroke="#382134" opacity=".19">
              <path d={`M0 0v${span}M5 6h${length * .35}m6 0h${length * .19}`} />
              <path d={`M${length * .22} ${span * .74}q26 0 35-1t${length * .46} 0`} strokeWidth=".7" />
            </g>
          ))}
        </g>
      ))}
      <rect width={width} height={height} fill="var(--r2-edge)" />
      {Object.entries(plan.desks).map(([id, desk]) => (
        <ellipse key={id} cx={desk.x} cy={desk.y - 52 * f} rx={140 * f} ry={112 * f} fill="var(--r2-pool)" opacity=".75" />
      ))}
      <ellipse cx={plan.table.x} cy={plan.table.y - 30 * f} rx={plan.table.width * 1.03} ry={plan.table.depth * 1.9} fill="var(--r2-pool)" opacity=".84" />
      <path d={`M0 ${height - 4}h${width}`} stroke="#39273b" strokeWidth="8" />
      <path d={`M0 ${height - 8}h${width}`} stroke="#f0ba88" opacity=".45" strokeWidth="2" />
    </>
  );
}

export function Skyline({ plan, daylight }: { plan: Plan; daylight: boolean }) {
  const { width, wall, windows } = plan;
  const { x, y, width: w, height: h, panes } = windows;
  return (
    <g>
      <rect width={width} height={wall} fill="#553846" />
      {Array.from({ length: Math.ceil(width / 18) }, (_, i) => (
        <path key={i} d={`M${18 * i} 0v${wall}`} stroke="#8f5f53" strokeWidth="2" />
      ))}
      <rect x={x - 5} y={y - 5} width={w + 10} height={h + 8} fill="#1f2334" rx="4" />
      <svg x={x} y={y} width={w} height={h}>
        <Sky daylight={daylight} />
        <path d={`M0 0h${w * .17}l${-h * .7} ${h}H0zM${w * .2} 0h12l${-h * .7} ${h}h-12z`} fill="#e6fdff" opacity=".08" />
      </svg>
      {Array.from({ length: panes - 1 }, (_, i) => (
        <g key={i} transform={`translate(${x + (i + 1) * w / panes} ${y})`}>
          <rect x="-2.6" width="5.2" height={h} fill="#252438" />
          <rect x="1.5" width="1.1" height={h} fill="#c0936d" opacity=".58" />
        </g>
      ))}
      <rect x={x - 6} y={y + h} width={w + 12} height="7" rx="2" fill="#ae6c4c" />
      <rect x={x - 6} y={y + h} width={w + 12} height="2" fill="#ffd395" />
      <path d={`M0 ${wall - 1}h${width}`} stroke="#261f30" strokeWidth="3" />
      {[.13,.872].map((position) => (
        <g key={position} transform={`translate(${x + w * position} 0) scale(${plan.furniture})`}>
          <path d="M0 0v28" stroke="#262136" strokeWidth="2.8" />
          <circle cy="37" r="40" fill="var(--r2-glow)" className="pendant-glow" />
          <rect x="-4" y="18" width="8" height="10" rx="2" fill="#d99455" />
          <ellipse cy="37" rx="15" ry="5" fill="#ffbb5f" />
          <circle cy="38" r="5" fill="#ffffd3" />
          <path d="M-16 36q1-14 16-14t16 14z" fill="#255361" stroke="#1c2436" strokeWidth="2" />
          <path d="M-11 32q2-6 8-7" fill="none" stroke="#84bbbd" strokeWidth="2" strokeLinecap="round" />
          <path d="M-16 36h32" stroke="#ffdd91" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
}

export function Rug({ table }: { table: Plan["table"] }) {
  const { x, y, width: w, depth: h } = table;
  return (
    <g transform={`translate(${x} ${y - h * .67}) scale(${w / 155} ${h / 62})`}>
      <rect x="-106" y="-64" width="212" height="134" rx="28" fill="#301e32" opacity=".35" />
      <rect x="-106" y="-67" width="212" height="132" rx="27" fill="#307071" />
      <rect x="-101" y="-62" width="202" height="122" rx="23" fill="none" stroke="#ebb672" strokeWidth="1.5" />
      <rect x="-94" y="-55" width="188" height="108" rx="18" fill="#225361" stroke="#52a39a" strokeWidth="2" />
      {[-1,1].map((dir) => (
        <g key={dir} transform={`translate(${dir * 87} 0)`} fill="#fecb83">
          {[-28,-10,10,28].map((dy) => <path key={dy} d={`M0 ${dy - 4}l3 4-3 4-3-4z`} />)}
        </g>
      ))}
      {Array.from({ length: 11 }, (_, i) => (
        <g className="rug-stitch" key={i} transform={`translate(${(i-5)*14} 38)`}>
          <path d="M-7 2 0-5l7 7" fill="none" stroke="#4e9292" strokeWidth="2" />
          <path d="M0-1l4 4-4 4-4-4z" fill={i%2 ? "#ed9971" : "#fbd29a"} />
        </g>
      ))}
    </g>
  );
}

export function Lamp({ left }: { left: boolean }) {
  return (
    <g transform={`translate(${left ? -52 : 52} -61) scale(${left ? 1 : -1} 1)`}>
      <path d="M0 0l-11-26 14-13" stroke="#333143" strokeWidth="3.5" strokeLinejoin="round" fill="none" />
      <circle cx="-11" cy="-26" r="3.6" fill="#ffd88c" stroke="#593736" strokeWidth="1" />
      <circle cx="9" cy="-31" r="27" fill="var(--r2-glow)" opacity=".9" />
      <path d="M-2-34q0-14 12-8l9 7-15 9z" fill="#264b53" stroke="#332c39" strokeWidth="1.5" />
      <path d="M4-26l15-9" stroke="#fff3b6" strokeWidth="3" strokeLinecap="round" />
      <path d="M4-26l15-9 20 34H-2z" fill="var(--r2-ray)" opacity=".36" />
    </g>
  );
}

/** One quiet resident who doesn't take assignments. */
export function StudioCat({ plan }: { plan: Plan }) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!awake) return;
    const timer = window.setTimeout(() => setAwake(false), 3300);
    return () => window.clearTimeout(timer);
  }, [awake]);
  return (
    <button
      type="button" className="resident" data-awake={awake}
      style={{ top: plan.id === "tall" ? "88.8%" : "89.5%", width: plan.id === "tall" ? "15%" : "7%" }}
      aria-label={awake ? "The studio cat is purring" : "Pet the studio cat"}
      onClick={() => setAwake(true)}
    >
      <svg viewBox="0 0 64 55" fill="none" aria-hidden="true">
        <ellipse cx="32" cy="42" rx="29" ry="9" fill="#321e30" opacity=".35" />
        <ellipse cx="32" cy="39" rx="28" ry="9" fill="#783e4f" />
        <ellipse cx="32" cy="36" rx="28" ry="8" fill="#d07666" />
        <path d="M11 36q-1-16 14-17t16 18z" fill="#eb8945" />
        <path d="M17 23q6 2 5 7m2-10q5 3 4 8m3-7q4 2 4 7" stroke="#ad5339" strokeWidth="2.7" strokeLinecap="round" />
        <g className="cat-head">
          <path d="M31 27l1-12 8 6h6l8-6 1 13q2 12-12 12T31 27" fill="#ffb264" />
          <path d="M31 30q8 2 12-3 4 5 12 3 1 10-12 10T31 30" fill="#ffedcd" />
          <g stroke="#432135" strokeWidth="2" strokeLinecap="round">
            <path className="sleeping-cat" d="M35 28q2 3 4 0m8 0q2 3 4 0" />
            <path className="curious-cat" d="M37 26v3m12-3v3" />
          </g>
          <path d="M41 32h4l-2 2z" fill="#aa533c" />
          {awake && <path className="cat-heart" d="M43 11q-10-7-5-10 3-1 5 2 2-3 5-2 5 3-5 10" fill="#ff6a83" stroke="#fff4da" />}
        </g>
        <path className="cat-tail" d="M12 32q4 11 19 4" stroke="#ffbf70" strokeWidth="8" strokeLinecap="round" />
      </svg>
    </button>
  );
}
