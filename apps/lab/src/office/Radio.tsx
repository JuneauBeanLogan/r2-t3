import { useId } from "react";
import type { Plan } from "./plan.ts";

// The observatory's little receiver takes one plant's place in the floor plan.
export function Radio({ plan, scale, call }: { plan: Plan; scale: number; call: () => void }) {
  const id = useId();
  const tall = plan.id === "tall";
  const point = plan.plants[tall ? 0 : 1]!;
  const size = Math.max(48, Math.min(92, 68 * scale * plan.furniture));
  return (
    <button type="button" className="radio" onClick={call}
      style={{
        left: Math.max(size / 2 + 2, (tall ? 40 : 54) * scale),
        top: point.y * scale, zIndex: Math.round(point.y), width: size,
      }}>
      <svg viewBox="0 0 64 59" aria-hidden="true">
        <defs>
          <linearGradient id={id} x2=".2" y2="1">
            <stop stopColor="#fffccf" /><stop offset=".5" stopColor="#9ddeef" /><stop offset="1" stopColor="#5884ae" />
          </linearGradient>
        </defs>
        <ellipse cx="34" cy="54" rx="27" ry="5" fill="#401d35" opacity=".65" />
        <g stroke="#18273f" strokeWidth="2" strokeLinejoin="round">
          <path d="M16 45h32l3 9H13Z" fill="#294459" />
          <path d="M24 34h16l5 13H19Z" fill="#6094a2" />
          <path d="M17 50h30" stroke="#b5f2f7" />
          <g className="radio-bowl">
            <path d="M8 24q4 14 24 14t24-14Z" fill={`url(#${id})`} />
            <ellipse cx="32" cy="24" rx="24" ry="4" fill="#327492" stroke="#c7fffc" />
            <path d="m19 25 13-11 13 11" strokeWidth="1.6" stroke="#c7fffc" fill="none" />
            <circle cx="32" cy="14" r="3" fill="#ffcd6f" strokeWidth="1.5" />
            <path className="radio-ping" d="M25 9q7-7 14 0M21 5q11-11 22 0" fill="none" strokeLinecap="round" stroke="#baffef" />
          </g>
          <circle cx="32" cy="38" r="5" fill="#ffbc65" />
        </g>
      </svg>
      Talk
    </button>
  );
}
