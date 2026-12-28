import { useId } from "react";

export type Signal = "request" | "blocked" | "working" | "quiet";

// Order is fixed even if a lane is empty. Spread marks evenly so close
// timestamps never merge. Busy workspaces get bounded, denser bands.
const orbits = [
  { signal: "quiet", radius: 31, start: -.34, capacity: 9 },
  { signal: "working", radius: 56, start: 0, capacity: 16 },
  { signal: "request", radius: 83, start: -.75, capacity: 24 },
] as const;

// The outer orbit shares its space between requests and blockers. When
// sampling a busy lane keep both represented, even a single blocker.
function blockedMarks({ blocked, request }: Record<Signal, number>, marks: number) {
  if (!blocked) return 0;
  if (!request) return marks;
  const share = Math.round(blocked * marks / (blocked + request));
  return Math.max(1, Math.min(marks - 1, share));
}

export function Orbits({ counts }: { counts: Record<Signal, number> }) {
  const light = useId();
  return (
    <svg className="live-orbits" viewBox="0 0 196 102" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={light}>
          <stop stopColor="#b4f7ff" stopOpacity=".56" />
          <stop offset=".18" stopColor="#65e9f3" stopOpacity=".16" />
          <stop offset="1" stopColor="#60bbff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform="translate(98 51) rotate(-17)">
        <ellipse rx="97" ry="38" fill={`url(#${light})`} />
        {orbits.map(({ signal, radius, start, capacity }) => {
          const total = counts[signal] + (signal === "request" ? counts.blocked : 0);
          const marks = Math.min(total, capacity);
          const height = radius * .32;
          const blocked = signal === "request" ? blockedMarks(counts, marks) : 0;
          return (
            <g key={signal} data-signal={signal}>
              <ellipse rx={radius} ry={height} stroke="currentColor" opacity={total ? .46 : .16} fill="none" />
              <ellipse rx={radius + 6} ry={height + 2} stroke="currentColor" opacity=".32"
                fill="none" strokeDasharray=".8 6" strokeWidth="1.5" />
              {signal === "working" && marks > 0 ? (
                // A dash per running thread. Moving one shared track keeps the
                // animation cost constant as more workers arrive.
                <g className="live-running" strokeLinecap="round" strokeDasharray={`.01 ${100 / marks - .01}`} fill="none">
                  <ellipse rx={radius} ry={height} pathLength="100" stroke="currentColor" strokeWidth="18" opacity=".14" />
                  <ellipse rx={radius} ry={height} pathLength="100" stroke="currentColor" strokeWidth="10" opacity=".4" />
                  <ellipse rx={radius} ry={height} pathLength="100" stroke="currentColor" strokeWidth="6" />
                  <ellipse rx={radius} ry={height} pathLength="100" stroke="white" strokeWidth="3" />
                </g>
              ) : Array.from({ length: marks }, (_, i) => {
                const angle = start + (i / marks) * 2 * Math.PI;
                const tone = i < blocked ? "blocked" : signal;
                const size = Math.sin(angle) > 0 ? 1 : .76;
                return (
                  <g key={i} data-signal={tone} transform={`translate(${radius * Math.cos(angle)} ${height * Math.sin(angle)}) rotate(17) scale(${size})`}>
                    <circle fill="currentColor" r="10" opacity=".11" />
                    <circle fill="currentColor" r="5.5" opacity=".25" />
                    {tone === "quiet" ? (
                      <circle fill="currentColor" r="3" />
                    ) : (
                      <path d="M0 -6 4.5 0 0 6 -4.5 0Z" fill="currentColor" />
                    )}
                    <circle fill="#fff" r="1.5" />
                  </g>
                );
              })}
            </g>
          );
        })}
        <circle r="11" fill={`url(#${light})`} />
        <path d="M-22 0 Q-1 -1 0 -8 Q1 -1 22 0 Q1 1 0 8 Q-1 1 -22 0Z" fill="#e5ffff" />
      </g>
    </svg>
  );
}
