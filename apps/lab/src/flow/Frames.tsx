import { BotFigure } from "../BotFigure.tsx";
import { Equipment } from "../office/Equipment.tsx";
import { STYLES, type Style } from "./brief.ts";

const captions = { auto: "Auto", cinematic: "Cinema", miniature: "Mini", paper: "Paper", natural: "Real" };

// A few frames of our own scenery act as swatches, never generated previews.
function Artwork({ look }: { look: Style }) {
  switch (look) {
    case "auto":
      return <>
        <path fill="#243454" d="M0 0h72v46H0z" />
        <path fill="#428892" d="M0 18Q23 13 35 6T73 3L72 14Q43 9 28 24T0 32" />
        <path fill="#68dec2" d="M0 17Q23 12 35 5T73 2L72 7Q50 2 31 14T0 23" />
        <path fill="#162639" d="m0 34 16-9 10 9 10-4 8 2 18-9 10 6v18H0" />
        <g fill="#fff6bd">
          <path d="M38 8q2 12 12 13-10 1-12 13-2-12-12-13Q36 20 38 8m16 5 1 4 4 1-4 1-1 4-1-4-4-1 4-1z" />
          <circle cx="17" cy="8" r="1.3" /><circle cx="21" cy="22" r="1" />
        </g>
      </>;
    case "cinematic":
      return <>
        <path fill="#e87567" d="M0 0h72v46H0z" />
        <circle cx="42" cy="22" r="15" fill="#ffce73" />
        <path fill="#733f59" d="M0 10l27 19 17-3 19-12 9 9v23H0" />
        <path fill="#302840" d="M0 21q35 22 72-2v27H0" />
        <path fill="#ffbb73" d="M43 30q-15 3-2 5t-3 11H22q23-8 16-10t5-6" />
        <path d="M0 3h72M0 43h72" stroke="#19182a" strokeWidth="6" />
      </>;
    case "miniature":
      return <>
        <path fill="#68b8ba" d="M0 0h72v46H0z" />
        <ellipse cx="35" cy="39" rx="25" ry="5" fill="#497a83" />
        <ellipse cx="35" cy="35" rx="25" ry="6" fill="#865c46" />
        <ellipse cx="35" cy="32" rx="25" ry="6" fill="#bcdf78" />
        <path fill="#217162" d="M15 31 22 8l8 23m13 0 7-18 6 18" />
        <path fill="#ffe3a3" d="M27 21 38 9l10 12v12H27z" />
        <path fill="#b07961" d="M34 24h6v9h-6z" />
        <path fill="none" stroke="#e75541" strokeWidth="5" d="m24 22 14-14 13 14" />
      </>;
    case "paper":
      return <>
        <path fill="#ffcf9e" d="M0 0h72v46H0z" />
        <path d="m0 20 12-7 25 12L59 8l13 13v13H0" fill="#da8165" />
        <path d="M0 25q10-9 24 0t24 0 24-2v23H0" fill="#25829a" />
        <path d="m14 24 18 5 10-17 2 15 14-3-12 11H25" fill="#fff8d3" />
        <path d="m32 29 10-17-5 16 6 5-18 2z" fill="#ffa16f" />
        <path d="M0 34q10-6 25 0t29-1 18 0v14H0" fill="#3eb5b0" />
        <path d="M0 43q16-6 29 0t28-1 15 0" fill="none" stroke="#97e1cc" strokeWidth="3" />
      </>;
    case "natural":
      return <>
        <path fill="#94cece" d="M0 0h72v46H0z" />
        <circle cx="47" cy="15" r="10" fill="#fff6b6" />
        <path fill="#637f76" d="M0 20 23 5l13 15 10-6 26 11v21H0" />
        <path fill="#e3f4db" d="M9 14 23 5l10 12-11-6-3 4-3-3z" />
        <path fill="#234e4e" d="M0 29q26 0 72-10v27H0" />
        <path fill="#132f39" d="M0 38h4L14 8l10 30 7-18 7 23 19-6 6-27 9 26v10H0" />
      </>;
  }
}

export function Frames({ value, onSelect }: { value: Style; onSelect: (look: Style) => void }) {
  return (
    <div className="flow-frames" role="group" aria-label="Visual style">
      {(Object.keys(STYLES) as Style[]).map((style) => (
        <button key={style} type="button" onClick={() => onSelect(style)} aria-pressed={value === style}
          aria-label={STYLES[style]} title={STYLES[style]}>
          <svg viewBox="0 0 72 46" aria-hidden="true"><Artwork look={style} /></svg>
          {captions[style]}
        </button>
      ))}
    </div>
  );
}

export function AtWork({ rendering }: { rendering: boolean }) {
  return (
    <div className="flow-workshop" aria-hidden="true">
      <div className="flow-reel">
        {(["natural", "cinematic", "paper", "miniature", "natural", "cinematic", "paper", "miniature"] as Style[]).map((style, index) => (
          <svg key={index} viewBox="0 0 72 46"><Artwork look={style} /></svg>
        ))}
      </div>
      {rendering ? <Equipment machine="projector" /> : <BotFigure bot="claude" />}
    </div>
  );
}
