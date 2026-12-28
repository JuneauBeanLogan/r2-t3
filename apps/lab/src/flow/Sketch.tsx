import type { Style } from "./brief.ts";
import { sketch } from "./sketch.ts";
import "./sketch.css";

const ink = "var(--sk-ink)";
const foam = "var(--sk-foam)";
const sea = "var(--sk-sea)";
const cream = "var(--sk-cream)";
const flare = "var(--sk-flare)";
const gold = "var(--sk-gold)";

function Tabby() {
  return (
    <g stroke={ink} strokeWidth="1.2">
      <path d="M-3 13q-10 2-9-4t-3-4" fill="none" stroke="#e57832" strokeWidth="3.3" />
      <path fill="#ed8136" d="M-6 12Q-7 4 0 1q7 2 6 12z" />
      <path fill="#ffac49" d="M-8-1l1-7 5 4h5l5-4v8q2 7-8 7t-8-8Z" />
      <g stroke="none">
        <path fill="#d15a3d" d="M-6-6l3 3-3 1zm13 0-3 3 3 1z" />
        <path fill="#c05b34" d="M-3-4h2v3zm4 0h2L1-1ZM-7-1l3 1-3 1zm15 0L5 0l3 1z" />
        <path fill={cream} d="M-7 2q4 1 7-1 3 2 8 1Q6 6 1 6t-8-4m4 10 3-5 3 5z" />
        <path fill={ink} d="M-1 2h3L.5 3.5z" />
      </g>
      <path d="M-5 11h1m8 0h1" stroke={cream} strokeWidth="2.1" />
      <path className="sk-eyes" d="M-3.5 0v1M4 0v1" strokeWidth="1.7" />
    </g>
  );
}

function Boat({ cat }: { cat: boolean }) {
  return (
    <>
      <path d="M8 35q10-2 19 0t16 0 20-1M24 39l13-.4m4 0 4-.3" fill="none" stroke={foam} strokeWidth="1.5" />
      <g className="sk-bob">
        <path d="M40 9v19" stroke={ink} strokeWidth="1.5" />
        <path d="M40 8q-4-2-9 1l8 2z" fill={flare} />
        <path d="M41 10q10 8 12 15l-12 1z" fill={cream} />
        <path d="M41 10q3 10 12 15l-12 1z" fill={gold} />
        {cat ? <g transform="translate(33 21) scale(.92)"><Tabby /></g> :
          <path d="M38 11Q27 17 20 26l18-2Z" fill={cream} />}
        <path d="M19 26q15 4 34 0l-7 7q-9 2-20 0Z" fill={ink} />
        <path d="M20 26q11 3 32 .5l-4 4q-12 2-23 0Z" fill={flare} />
        <path d="M20 26q10 3 32 .5" fill="none" stroke={cream} strokeWidth="1.6" />
      </g>
    </>
  );
}

function Laundry({ stars }: { stars: boolean }) {
  return (
    <>
      <path d="M0 31h72v15H0Z" fill={sea} />
      <g fill={foam} stroke={ink} strokeWidth="1.4">
        <path d="M-9 10H19v27H-9zm62 0h28v27H53z" />
        <circle cx="6" cy="25" r="8" fill={sea} /><circle cx="66" cy="25" r="8" fill={sea} />
      </g>
      <path d="M0 13h15m42 0h15M0 40h16m40 0h16" stroke={cream} strokeWidth="1.7" />
      <path d="M1 24q1-4 5-4m55 4q1-4 5-4" stroke={cream} strokeWidth="1.6" fill="none" opacity=".55" />
      <path fill={ink} opacity=".6" d="M15 40l4-5h34l4 5Z" />
      <rect x="21" y="6" width="30" height="32" rx="2" fill={cream} stroke={ink} strokeWidth="1.5" />
      <path d="M22 13h27v23H23Z" fill={foam} />
      <path d="M25 10h7m7 0h1" stroke={ink} strokeWidth="2.4" />
      <path d="M44 10h2" stroke={flare} strokeWidth="3" />
      <circle cx="36" cy="25" r="10" fill={ink} stroke={cream} strokeWidth="2.3" />
      <g transform="translate(36 25)">
        <g className="sk-drum">
          {stars ? (
            <g fill={gold}>
              <path d="M-1-7Q0-1 5 0 0 0-1 6q-1-6-6-6 5-1 6-7M4 1l1 2 2 1-2 1-1 2-1-2-2-1 2-1Z" />
              <circle cx="4" cy="-5" r="1.3" /><circle cx="-6" cy="4" r="1" />
            </g>
          ) : <>
            <path d="M-8 2Q-3-5 2 0t6-3Q8 9-1 8t-7-6" fill={flare} />
            <path d="M-7-2Q1 4 5-4 6 6-2 5t-5-7" fill={foam} />
          </>}
        </g>
      </g>
      <path d="M24 41h16m3 0h5M28 23q1-5 6-6" fill="none" stroke={cream} strokeWidth="1.6" opacity=".65" />
    </>
  );
}

function Rocket() {
  return (
    <g transform="translate(36 21) rotate(12)">
      <path className="sk-thrust" d="M-4 8Q-6 13 0 20q6-7 4-12Z" fill={gold} />
      <path d="M-2 8 0 17 2 8Z" fill={cream} />
      <path d="M0-1q-10 1-10 12l10-5 10 5Q10 0 0-1" fill={flare} stroke={ink} />
      <path d="M0-16Q-10-7-5 7H5Q10-7 0-16Z" fill={cream} stroke={ink} strokeWidth="1.2" />
      <path d="M0-16Q-4-12-5-8H5q-1-5-5-8M-5 6H5L4 9h-8Z" fill={flare} />
      <circle r="3.8" cy="-2" fill={sea} stroke={ink} strokeWidth="1.6" />
      <path d="M-2-3l2-1" stroke={cream} strokeWidth="1.4" />
    </g>
  );
}

function Bloom() {
  return (
    <>
      <path fill="none" stroke={ink} strokeWidth="2" d="M0 0q-2 12 1 21" />
      <path fill={foam} stroke={ink} d="M0 16q-1-7-11-7 5 9 11 7m0-3q2-8 10-8-1 6-10 8" />
      <g className="sk-petals">
        <path fill={flare} stroke={ink} d="M-3-5q-2-9 4-7 4 0 3 7 6-5 7 0 2 4-5 6 8 3 3 7-4 3-7-3 1 8-5 6-5-2 0-8-7 5-9 0-1-4 6-5-6-5-1-7 3-1 4 4Z" />
        <circle r="4.5" fill={gold} stroke={ink} />
        <path d="M-2 0h.1M1-2h.1m0 4h.1" stroke={ink} strokeWidth="1.6" />
      </g>
    </>
  );
}

// Unfamiliar ideas stay on the drawing board. The lengths of the most
// recent words shape the pencil strokes without copying any text into SVG.
function Pencil({ idea }: { idea: string }) {
  const marks = idea.trim().split(/\s+/).slice(-4);
  return (
    <>
      <path fill={ink} opacity=".5" d="m11 13 46-5 6 25-44 9Z" />
      <path fill={foam} d="m15 7 43 4-4 29-42-6Z" />
      <path fill={cream} d="M14 10l41-5 4 28-42 6Z" />
      <g transform="rotate(-7 36 23)">
        {marks.map((word, i) => <path key={i} d={`M22 ${14 + i * 4}q5 1 ${5 + Math.min(12, word.length)} 0`} fill="none" stroke={sea} strokeWidth="1.8" />)}
        <path d="M22 30q8-4 13 0" fill="none" stroke={flare} strokeWidth="2" />
      </g>
      <g className="sk-pencil">
        <path d="M34 30l2-9L49 6l6 5-14 16Z" fill={gold} stroke={ink} strokeWidth="1.4" />
        <path d="M34 30l2-9 5 6Z" fill="#f7c188" />
        <path d="m34 30 1-5 3 3Z" fill={ink} />
        <path d="M47 9l3-4 6 5-3 4Z" fill={flare} stroke={ink} />
        <path d="M38 21l8-10" stroke={cream} strokeWidth="1.6" />
      </g>
    </>
  );
}

// The 9:16 crop shows only x=23…49. Keep the heart of each drawing there.
export function Sketch({ idea, look }: { idea: string; look: Style }) {
  const { subject, cat, aurora, stars, night } = sketch(idea);
  return (
    <g className="flow-sketch" data-look={look} data-night={night} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path fill="var(--sk-sky)" d="M0 0h72v46H0Z" />
      {aurora && (
        <g className="sk-lights">
          <path d="M-1 23Q19 4 33 10T75 0v8q-22 17-39 9T-1 27Z" fill="#3cb9b4" />
          <path d="M-1 22Q18 3 34 8T75-2v6Q52 20 34 12T-1 25Z" fill="#9efbd7" />
        </g>
      )}
      {stars || aurora ? (
        <g fill={cream}>
          <path d="M10 4l1 2 2 1-2 .5-1 2-1-2-2-.5 2-1zm47 8 1 3 3 1-3 1-1 3-1-3-3-1 3-1z" />
          <path d="M19 17h.1M27 6h.1M35 18h.1M46 11h.1M64 6h.1M7 23h.1M42 5h.1" stroke={cream} strokeWidth="1.7" />
        </g>
      ) : night ? <path d="M12 3q-7 0-5 5 2 4 8-1-5 1-3-4" fill={cream} /> : <circle cx="56" cy="14" r="7" fill={gold} />}
      <path d="M0 22l12-7 12 11 9-4 13 8 13-11 13 4v23H0Z" fill="var(--sk-far)" />
      <path d="M0 26q16 5 30 3t42-3v20H0Z" fill={sea} />
      <path d="M0 39q18-6 33 1t39-4v10H0Z" fill={ink} opacity=".6" />
      <g key={subject} className="sk-subject">
        {subject === "boat" && <Boat cat={cat} />}
        {subject === "washer" && <Laundry stars={stars} />}
        {subject === "rocket" && <Rocket />}
        {subject === "bookshop" && (
          <g stroke={ink} strokeWidth="1" strokeLinejoin="round">
            <path fill={ink} d="M0 0h72v46H0Z" />
            <path d="M0 22h72M0 5h72" stroke={gold} strokeWidth="2" />
            {[6,13,22,31,47,55,63].map((x, i) =>
              <rect key={x} x={x} y={i % 3 + 7} width="6" height={14 - i % 3} fill={[sea, flare, gold][i % 3]} />)}
            <path fill={cream} d="M15 30q9-4 21 1 10-6 20-4l5 10q-11-2-24 4-12-5-25-1z" />
            <path fill={gold} d="M32 32V19h8v13q-3 3-8 0Z" />
            <path fill={flare} d="M37 9q-9 9-1 10 6 0 1-10Z" />
            <path d="M36 15v2" stroke={cream} strokeWidth="2" />
          </g>
        )}
        {subject === "garden" && <>
          <g transform="translate(12 27) scale(.72)"><Bloom /></g>
          <g transform="translate(58 23) scale(.85)"><Bloom /></g>
          {!cat && <g transform="translate(36 18)"><Bloom /></g>}
        </>}
        {(subject === "cat" || (subject === "garden" && cat)) && <>
          <ellipse cx="33" cy="36" rx="17" ry="2.6" fill={ink} opacity=".55" />
          <g transform="translate(36 20) scale(1.25)"><Tabby /></g>
        </>}
        {subject === "sky" && <path fill={gold} d="M36 10q1 10 10 11-9 0-10 10-2-10-10-10 9-1 10-11m0 22-9 2 13 2-8 3 13-4-10-1Z" />}
        {subject === "pencil" && <Pencil idea={idea} />}
      </g>
      {look === "cinematic" && <path d="M0 2h72M0 44h72" stroke={ink} strokeWidth="5" />}
      {look === "paper" && <path d="M2 2l67 39L44 29 29 46l10-18Z" fill={cream} opacity=".23" />}
    </g>
  );
}
