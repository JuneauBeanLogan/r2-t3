import { memo } from "react";
import type { Machine } from "./stack.ts";

function Reel({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 13)`}>
      <circle r="11.9" fill="#ffbd62" />
      <g className="film-reel" fill="#733549" stroke="none">
        <circle r="2.2" />
        {[0, 72, 144, 216, 288].map((a) => <circle key={a} cy="-6.8" r="2.6" transform={`rotate(${a})`} />)}
      </g>
      <path d="M-9-2Q-7-9-1-9.5" fill="none" stroke="#ffe8a5" />
    </g>
  );
}

/** Every shape is legible down to a 44px shelf slot. No remote icons. */
function Hardware({ machine }: { machine: Machine }) {
  switch (machine) {
    case "projector": return (
      <>
        <path d="M31 36l-8 10m17-10 8 10" strokeWidth="4" />
        <Reel x={22} /><Reel x={46} />
        <rect x="15" y="20" width="40" height="20" rx="5" fill="#21758a" />
        <path d="M20 23h29" stroke="#65d5cf" />
        <path d="M16 28H8l-5-4v16l5-4h8z" fill="#ffd485" />
        <path d="M3 27v10" className="film-bulb" stroke="#d7fffb" strokeWidth="3" />
        <path d="M41 28h8m-8 5h8" stroke="#103c56" strokeWidth="2.8" />
        <circle r="4" cx="28" cy="31" fill="#fff2c8" />
      </>
    );
    case "press": return (
      <>
        <path d="M10 23v18h44V23" fill="#354762" />
        <g className="press-in">
          <path d="M16 33V5h32v28" fill="#fff9da" />
          <path d="M25 11v18m0-6q13 0 13-9" fill="none" stroke="#277970" strokeWidth="3" />
          <g fill="#35bf9c" stroke="#215061"><circle cx="25" cy="11" r="3.4" /><circle cx="25" cy="28" r="3.4" /><circle cx="38" cy="13" r="3.4" /></g>
        </g>
        <path d="M6 25h7v6h38v-6h7v18H6Z" fill="#495c83" />
        <path d="M18 35h27" stroke="#172839" strokeWidth="3" /><circle r="2.3" cx="52" cy="35" fill="#ffbc78" stroke="none" />
        <path className="press-out" d="M20 40h24l5 7H15Z" fill="#b6f4d7" />
      </>
    );
    case "easel": return (
      <>
        <path d="M32 4V40M27 25 15 47m22-22 11 22" strokeWidth="6" stroke="#733e34" />
        <path d="M32 4V40M27 25 15 47m22-22 11 22" strokeWidth="3" stroke="#ffbd76" />
        <rect x="9" y="7" width="45" height="32" rx="3" fill="#fff6dc" />
        <g stroke="none">
          <circle className="palette-swatch" r="9" cx="23" cy="20" fill="#f25b70" />
          <path d="M24 33 35 14 47 33" fill="#2873a6" />
          <circle cx="44" cy="16" r="5" fill="#f8bc37" />
        </g>
        <path d="M10 39h44" strokeWidth="4" stroke="#db8357" />
      </>
    );
    case "console": return (
      <>
        <rect x="7" y="4" width="50" height="37" rx="6" fill="#e7d1ac" />
        <rect x="12" y="9" width="40" height="24" rx="4" fill="#14364b" />
        <path className="terminal-prompt" d="m19 16 6 5-6 5m10 0h10" fill="none" stroke="#91ffd8" strokeWidth="3.5" pathLength="1" />
        <path d="M46 37h4" stroke="#a54c32" />
        <path d="M13 40h38l6 7H7Z" fill="#ffdfae" />
      </>
    );
    case "notebook": return (
      <>
        <rect x="11" y="8" width="39" height="38" rx="5" fill="#fff7d8" />
        <rect x="11" y="4" width="39" height="37" rx="5" fill="#e56848" />
        <path d="M19 5v35M11 13H7m4 9H7m4 9H7" stroke="#6c3440" strokeWidth="3" />
        <rect x="24" y="11" width="20" height="11" rx="2" fill="#ffebbe" stroke="none" />
        <path d="m33 36 4 10 5-10" fill="#ffcf66" />
        <path className="terminal-prompt" d="M28 15h11m-11 4h8" stroke="#9e554a" pathLength="1" />
      </>
    );
    case "scope": return (
      <>
        <path d="M32 28 18 46m14-18 15 18M32 28v18" strokeWidth="4" />
        <g className="scope-barrel" transform="rotate(-24 32 22)">
          <path d="M4 19h18v7H4Z" fill="#f4bd64" />
          <path d="M14 15h28v14H14Z" fill="#52cdc4" />
          <path d="M33 12h21v20H33Z" fill="#ffa263" />
          <ellipse cx="54" cy="22" rx="5" ry="11" fill="#235584" />
          <path d="M54 15v5" stroke="#d3f6ff" />
        </g>
      </>
    );
    case "greenhouse": return (
      <>
        <path d="M8 42V20L32 4l24 16v22Z" fill="#b8f7ef" />
        <path d="M8 20h48M32 4v38" stroke="#549ea2" />
        <path className="seedling" d="M32 42q-1-20-17-16 2 14 17 10 0-19 15-20-1 17-15 17" fill="#4cb27b" />
        <rect x="5" y="38" width="54" height="8" rx="2" fill="#de7d4f" />
      </>
    );
    case "launchpad": return (
      <>
        <g className="pad-rocket">
          <path d="M24 23q-12 0-11 17l10-6h18l10 6q-1-17-11-17" fill="#fa6847" />
          <path d="M23 38Q17 14 32 2q15 12 9 36Z" fill="#fff8d5" />
          <path d="M24 12Q27 5 32 2q5 3 8 10Z" fill="#f35b41" />
          <circle cx="32" cy="23" r="5" fill="#5ddce2" />
        </g>
        <rect x="7" y="40" width="50" height="6" rx="2" fill="#ffbb65" />
      </>
    );
  }
}

export const Equipment = memo(function Equipment({ machine }: { machine: Machine }) {
  return (
    <svg className="equipment" viewBox="0 0 64 50" stroke="#342439" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" focusable="false">
      <ellipse cx="32" cy="46" rx="27" ry="4" stroke="none" fill="#271636" opacity=".32" />
      <Hardware machine={machine} />
    </svg>
  );
});
