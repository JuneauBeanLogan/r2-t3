import { useId } from "react";
import type { FlowBrief } from "./brief.ts";
import { Sketch } from "./Sketch.tsx";
import { framing } from "./framing.ts";
import "./viewfinder.css";

interface Props {
  brief: FlowBrief;
  note: string;
}

const directions: Record<string, number> = { "Pan left": 180, "Pan right": 0, "Tilt up": -90, "Tilt down": 90 };

// A schematic of the camera direction, never a preview of a generated scene.
// Both layouts reserve space for short inscriptions outside the reticle.
export function Viewfinder({ brief, note }: Props) {
  const { aspect } = brief;
  const light = useId();
  const cues = framing(note);
  const tall = aspect === "9:16";
  const width = tall ? 108 : 320;
  const height = tall ? 192 : 180;
  const pitch = tall ? 116 : 7;
  const x = width * (cues?.x === "left" ? 1 / 3 : cues?.x === "right" ? 2 / 3 : .5);
  const y = height * (cues?.y === "high" ? 1 / 3 : cues?.y === "low" ? 2 / 3 : .5);
  const zoom = cues?.x || cues?.y ? 4 / 3 : 1;
  const labelLeft = x > width / 2;
  const above = y >= height / 2;
  const { movement, shot } = cues ?? {};
  const title = cues?.angle ?? shot ?? movement;
  const badge = [movement, shot].find(label => label && label !== title);
  const heading = movement ? directions[movement] : undefined;
  const radius = tall ? 24 : 39;
  const inset = tall ? -12 : 14;
  const edge = labelLeft ? inset : width - inset;
  const textY = above ? 31 : height - 27;
  const bearing = labelLeft ? -1 : 1;
  const elbow = x + bearing * (radius + (tall ? 12 : 28));
  const end = tall ? (labelLeft ? -107 : width + 107) : edge;

  return (
    <div className="shot-diagram" aria-hidden="true" data-annotated={!!note}>
      <svg viewBox={`${-pitch} -8 ${width + pitch * 2} ${height + 16}`} fill="none" focusable="false">
        <defs>
          <radialGradient id={light}>
            <stop stopColor="currentColor" stopOpacity=".48" />
            <stop offset=".38" stopColor="currentColor" stopOpacity=".13" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        </defs>
        <svg width={width} height={height} overflow="hidden" className="diagram-scene">
          <g className="diagram-focus" transform={`translate(${x} ${y})`}>
            <svg x={-width * zoom / 2} y={-height * zoom / 2} width={width * zoom} height={height * zoom}
              viewBox="0 0 72 46" preserveAspectRatio="xMidYMid slice">
              <Sketch idea={brief.idea} look={brief.style} />
            </svg>
          </g>
        </svg>
        <g className="diagram-grid">
          {[1, 2].map(i => <path key={i} d={`M${width * i / 3} 0v${height}M0 ${height * i / 3}h${width}`} />)}
          <path d={`M0 0H${width}V${height}H0Z`} />
        </g>
        <g stroke="currentColor">
          <path className="diagram-gates" d={`M0 19V0H19M${width - 19} 0h19v19M0 ${height - 19}v19h19M${width - 19} ${height}h19v-19`} />
          <path d={`M0 ${height / 2}h7M${width} ${height / 2}h-7M${width / 2} 0v6M${width / 2} ${height}v-6`} />
        </g>
        <path className="diagram-horizon" d={`M0 ${y}h${width}`} stroke="currentColor" />
        {title && (
          <g className="diagram-leader">
            <path d={`M${x + bearing * radius * .8} ${y + (above ? -1 : 1) * radius * .6}L${elbow} ${textY + 7}H${end}`} stroke="currentColor" opacity=".8" />
            <text x={edge} y={textY} textAnchor={labelLeft !== tall ? "start" : "end"}>{title}</text>
          </g>
        )}
        <g className="diagram-scale" textAnchor={labelLeft ? "end" : "start"}>
          {badge && <text x={labelLeft ? width - 12 : 12} y={tall ? 26 : 21}>{badge}</text>}
          <text x={labelLeft ? width - 12 : 12} y={height - 13}>{aspect}</text>
        </g>
        <g className="diagram-focus" transform={`translate(${x} ${y})`} stroke="currentColor">
          <circle r={radius + 9} fill={`url(#${light})`} stroke="none" className="diagram-glow" />
          <circle r={radius} opacity=".45" />
          <circle r={radius - 5} strokeDasharray="1 4" opacity=".8" />
          <circle className="diagram-sight" r={radius - 1} pathLength="120" strokeDasharray="6 24" strokeDashoffset="3" />
          <path d={`M0 ${-radius - 3}v7M${-radius - 3} 0h7M0 ${radius + 3}v-7M${radius + 3} 0h-7`} />
          <path d="M-15 0h8m14 0h8M0-15v8M0 7v8" />
          <circle r={tall ? 4 : 6} fill={cues?.x || cues?.y ? "currentColor" : "none"} />
          {heading !== undefined && (
            <g transform={`rotate(${heading})`}>
              <path className="diagram-travel" d="M-4 -5L1 0L-4 5" strokeWidth="1.7" />
            </g>
          )}
          {movement && /^(?:Push|Pull|Zoom)/.test(movement) && (
            <circle className="diagram-zoom" data-in={movement.endsWith("in")} r={radius} />
          )}
        </g>
      </svg>
    </div>
  );
}
