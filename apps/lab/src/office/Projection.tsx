import { useId } from "react";
import type { Ticket } from "../flow/useDirector.ts";
import type { Plan, Point } from "./plan.ts";
import "./projection.css";

const labels = {
  filming: "Watch", premiere: "Play film",
  writing: "Watch", framing: "Watch", ready: "Open draft", attention: "Check draft",
} satisfies Record<Ticket, string>;

interface Props {
  state: Ticket;
  plan: Plan;
  scale: number;
  source?: Point;
  resume: () => void;
}

// A real request casts light from the actual shelf slot. The image knows
// only the status, so the office can never display a word of the draft.
export function Projection({ state, plan, scale, source, resume }: Props) {
  const id = useId();
  const { table, furniture } = plan;
  const x = table.x * scale;
  const y = (table.y - 27 * furniture - table.depth) * scale;
  const size = Math.max(48, Math.min(90, 64 * scale * furniture));
  const from = source && { x: source.x * scale, y: source.y * scale };
  return (
    <div className="projected" data-state={state}>
      <svg width="100%" height="100%" aria-hidden="true" className="table-light" style={{ zIndex: plan.wall + 33 }}>
        <defs>
          <radialGradient id={id}><stop stopColor="currentColor" stopOpacity=".78" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
        </defs>
        {from && (
          <g className="projected-beam">
            <path d={`M${from.x} ${from.y}L${x - size * .68} ${y}h${size * 1.36}Z`} opacity=".15" fill="currentColor" />
            <path d={`M${from.x} ${from.y}L${x} ${y - size * .48}`} stroke="currentColor" strokeWidth="1.6"
              strokeDasharray="1 15" strokeLinecap="round" className="incident-light" />
            <circle cx={from.x} cy={from.y} r={size * .42} fill={`url(#${id})`} />
          </g>
        )}
        <ellipse cx={x} cy={y - size * .45} rx={size} ry={size * .9} fill={`url(#${id})`} />
      </svg>
      <button type="button" style={{ left: x, top: y, width: size * 1.45, zIndex: Math.round(table.y) + 2 }}
        aria-haspopup="dialog" aria-label={labels[state] + " · Return to Flow"} onClick={resume}>
        <svg key={state} className="projected-page" width={size} height={size * .82} viewBox="0 0 72 58" aria-hidden="true">
          <g stroke="#1f394b" strokeWidth="2.2" strokeLinejoin="round">
            {state === "ready" ? (
              <>
                <path fill="#69b9bc" d="M8 23 36 5l28 18v27H8Z" />
                <rect fill="#fff9d3" x="16" y="12" width="40" height="32" rx="3" />
                <path fill="#89edd9" d="M8 22 36 38 64 22V51H8Z" />
                <path d="m9 50 21-15m33 15L42 35" />
                <circle cx="36" cy="38" r="8" fill="#172941" />
                <path fill="#ffe183" stroke="none" d="m36 31 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
              </>
            ) : (
              <g transform="rotate(-9 36 32)">
                <path fill="#ea984c" d="M12 12h47v41H12z" />
                <path fill="#fff3cd" d="M12 6h47v42H12z" />
                {state === "framing" ? <path fill="#4b86a6" d="M20 18h20v18H20zM40 26l10-6v15l-10-5z" />
                  : state === "attention" ? <path d="M36 15v15m0 5v4" strokeWidth="5" />
                  : <>
                    <path stroke="#548796" d="M20 17h30M20 25h25M20 33h14" />
                    <path d="M34 35l3-10L59 3l7 7-22 22Z" className="pencil" fill="#ffbd49" />
                  </>}
              </g>
            )}
          </g>
        </svg>
        <span>{labels[state]}</span>
      </button>
    </div>
  );
}
