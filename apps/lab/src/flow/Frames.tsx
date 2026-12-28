import { useId } from "react";
import { useScrub } from "./useScrub.ts";
import { BotFigure } from "../BotFigure.tsx";
import { Equipment } from "../office/Equipment.tsx";
import { Sky } from "../office/Sky.tsx";
import { Sketch } from "./Sketch.tsx";
import { Proof } from "../cinema/Proof.tsx";
import { STYLES, type FlowBrief, type Style, type Writer } from "./brief.ts";
import "./workshop.css";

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

const film: Style[] = ["natural", "miniature", "auto", "cinematic", "paper"];

interface FilmProps {
  value: Style;
  preview: (style?: Style) => void;
  onSelect: (style: Style) => void;
}

export function Frames({ value, preview, onSelect }: FilmProps) {
  const scrub = useScrub(film, preview, onSelect);
  const selected = useId();
  const holes = "M-10 42Q200 -24 410 42M-10 102Q200 36 410 102";

  return (
    <div className="flow-frames" role="group" aria-label="Visual style" {...scrub}>
      <svg className="film-stock" aria-hidden="true" viewBox="0 0 400 112">
        <clipPath id={selected}><rect x={80 * film.indexOf(value) + 1} width="78" height="112" /></clipPath>
        <path d="M-10 72Q200 6 410 72" stroke="#050b14" strokeWidth="70" />
        <path d={holes} stroke="currentColor" strokeWidth="5" strokeDasharray="6 6" />
        <path d={holes} clipPath={`url(#${selected})`} stroke="var(--gold)" strokeWidth="5" strokeDasharray="6 6" />
      </svg>
      {film.map((style, index) => (
        <button key={style} type="button" onClick={() => onSelect(style)} aria-pressed={value === style}
          aria-label={STYLES[style]} title={STYLES[style]}>
          <span style={{ top: `${4 + (index - 2) ** 2 * 1.2}cqw`, transform: `rotate(${(index - 2) * 6.8}deg)` }}>
            <svg viewBox="0 0 72 46" aria-hidden="true"><Artwork look={style} /></svg>
            <b>{captions[style]}</b>
          </span>
        </button>
      ))}
    </div>
  );
}

function ScreeningRoom({ brief, glow }: { brief: FlowBrief; glow: string }) {
  const tall = brief.aspect === "9:16";
  return (
    <>
      <path fill="#503441" d="M0 0h360v115H0z" />
      <path d="M0 56h360" stroke="#8b5950" strokeWidth="112" strokeDasharray="2 18" strokeLinecap="butt" />
      <rect x="109" y="4" width="240" height="88" fill="#261f35" rx="4" />
      <svg x="114" y="8" width="230" height="80"><Sky daylight={false} /></svg>
      <path stroke="#2d2436" strokeWidth="5" d="M224 5v85M312 5v85" />
      <path d="M107 91h244" stroke="#e8a566" strokeWidth="5" />
      <circle cx="283" cy="33" r="80" fill={glow} />
      <path d="M283 0v17" stroke="#211c31" strokeWidth="4" />
      <circle cx="283" cy="32" r="6" fill="#fff8bc" />
      <path d="M262 31Q266 14 283 14T304 31Z" fill="#246275" stroke="#24213b" strokeWidth="2" />
      <path d="M262 31h42m-34-6q2-5 9-6" stroke="#ffd788" strokeWidth="3" />

      <path d="M34 0v17M94 0v17" stroke="#291e34" strokeWidth="3" />
      <rect x="12" y="15" width="104" height="72" rx="3" fill="#ffe9bf" />
      <rect x="17" y="20" width="94" height="60" fill="#211e34" />
      <svg key={brief.aspect} x={tall ? 47 : 17} y={tall ? 20 : 23.5} width={tall ? 34 : 94}
        height={tall ? 60 : 53} viewBox="0 0 72 46" preserveAspectRatio="xMidYMid slice" className="wall-sketch">
        {!brief.idea.trim() ? <Artwork look={brief.style} />
          : __R2_FLOW__.render ? <Sketch look={brief.style} idea={brief.idea} /> : <Proof brief={brief} />}
      </svg>
      <path className="shot-finder" d={tall
        ? "M43 28V21h-7m49 7V21h7M43 72v7h-7m49-7v7h7"
        : "M24 36v-7h7m66 0h7v7M24 64v7h7m66 0h7v-7"}
        fill="none" stroke="#fff9da" strokeWidth="1.5" />
      <path d="M11 15h106M11 86h106" stroke="#262237" strokeWidth="6" />
      <path d="M13 14h102M13 85h102" stroke="#dca66e" strokeWidth="2" />
      <g className="shot-light" fill="#ffed9f">
        <path d="M255 95 111 20v60l144 32" opacity=".22" />
        <path d="M255 97 111 30l144 78" opacity=".2" />
        <path className="shot-dust" d="M128 56h.1M139 72h.1M211 88h.1M225 94h.1M234 102h.1" stroke="#fff6bf" strokeWidth="2" />
      </g>
    </>
  );
}

function Desk() {
  return (
    <>
      <path d="M0 109h360v55H0z" fill="#904741" />
      <path d="M0 109h360v39H0z" fill="#df9258" />
      <path d="M0 111h360v13H0zm0 25h360v8H0Z" fill="#ffbf78" />
      <path d="M0 126h360M0 146h360" stroke="#ffe2a9" strokeWidth="2" />
      <path d="M4 155h352" stroke="#673646" strokeWidth="5" strokeDasharray="114 7" />
      <path d="M0 117h12m28 4h45m-7-6h20m-75 23h53m146-3h25m82-16h29" stroke="#b4634a" opacity=".6" />
      <ellipse cx="44" cy="133" rx="27" ry="6" fill="#602437" opacity=".32" />
      <path className="shot-steam" d="M32 103q5-5 1-9t0-10m8 18q-4-5 0-9" stroke="#ffebbb" strokeWidth="2.5" fill="none" />
      <path d="M45 111q20-5 12 10-3 4-10 3" fill="none" stroke="#81cfbf" strokeWidth="4" />
      <path d="M21 108h29l-2 18q-1 11-24 5z" fill="#389fa3" />
      <ellipse cx="35.5" cy="108" rx="14" ry="4" fill="#7c3c35" stroke="#a8edde" strokeWidth="3" />
      <path d="m35 114 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffec9f" />
      <path d="M129 118h81l14 25H118z" fill="#9e5448" />
      <path d="M129 115h81l14 25H118z" fill="#fff0c6" />
      <path d="m136 120-5 15h33l1-15zm34 0v15h39l-6-15z" stroke="#bf8e68" fill="none" />
      <path d="m134 132 9-6 6 4 6-3 7 5" fill="#448a95" />
      <circle cx="155" cy="124" r="2.5" fill="#ea7754" />
      <path className="shot-ink" d="m173 132 7-6 5 4 8-7 10 9" fill="none" stroke="#486a7c" strokeWidth="2" pathLength="1" />
    </>
  );
}

function Projectionist({ muse }: { muse: boolean }) {
  return (
    <g className="shot-artist">
      {muse ? <svg x="115" y="18" width="90" height="113" overflow="visible"><BotFigure bot="muse" /></svg> :
        <>
          <svg x="122" y="23" width="75" height="94" overflow="visible"><BotFigure bot="claude" /></svg>
          <path d="M124 76V65Q124 44 158 44T195 65V76" fill="none" stroke="#172b43" strokeWidth="6" />
          <path d="M124 66v16M195 66v16" stroke="#17354b" strokeWidth="14" />
          <path d="M120 67v14M199 67v14" stroke="#55bfb7" strokeWidth="6" />
        </>}
    </g>
  );
}

function Clapper() {
  return (
    <g transform="translate(128 81) rotate(-7)" strokeLinecap="butt">
      <rect width="76" height="54" rx="4" fill="#222840" stroke="#edc787" strokeWidth="2" />
      <path d="M1 6h74" stroke="#fff4d1" strokeWidth="9" strokeDasharray="9" />
      <g className="shot-clap">
        <rect width="76" height="11" rx="2" y="-11" fill="#222840" stroke="#edc787" strokeWidth="2" />
        <path d="M10-5h65" stroke="#fff4d1" strokeWidth="9" strokeDasharray="9" />
      </g>
      <path d="M38 15Q39 31 55 32 39 33 38 49 37 33 21 32 37 31 38 15" fill="#8ae7da" />
    </g>
  );
}

function CameraCard() {
  return (
    <g className="shot-note">
      <rect x="-16" y="-3" width="32" height="27" rx="2" fill="#fff1ab" />
      <path d="M-10 6H3v12h-13ZM3 11l7-5v12l-7-5" fill="#376979" />
      <circle r="3.5" fill="#ff6955" />
    </g>
  );
}

interface WorkshopProps {
  brief: FlowBrief;
  task: Writer | "render" | null;
  working: boolean;
  ready: boolean;
}

export function AtWork({ task, brief, working, ready }: WorkshopProps) {
  const muse = !task || task === "qwen";
  const light = useId();
  const glow = `url(#${light})`;
  const filming = task === "render";
  return (
    <svg className="flow-workshop" viewBox="0 0 360 164" aria-hidden="true" focusable="false"
      strokeLinecap="round" strokeLinejoin="round" data-filming={filming} data-working={working} data-ready={ready}>
      <defs>
        <radialGradient id={light}>
          <stop stopColor="#fff6bb" stopOpacity=".95" />
          <stop offset=".45" stopColor="#ffc170" stopOpacity=".4" />
          <stop offset="1" stopColor="#ff9057" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ScreeningRoom brief={brief} glow={glow} />
      {!filming && <Projectionist muse={muse} />}
      <Desk />
      {filming ? <Clapper /> : (
        <>
          <g className="shot-pencil">
            <path d="M183 132l-1-12 9 3z" fill="#5c3443" />
            <path d="m183 121 19-64 9 3-20 64z" fill="#ffcf4c" stroke="#6f3c3d" strokeWidth="1.6" />
            <path d="m202 57 9 3-2 7-9-3z" fill="#ff886e" />
            <path d="m200 65 9 3" stroke="#fff3db" strokeWidth="4" />
          </g>
          {muse ? <circle cx="197" cy="82" r="6" fill="#fa9c8c" /> :
            <rect x="192" y="77" width="12" height="10" fill="#d97757" />}
        </>
      )}
      <path d="M232 127h114m-118 9h122" stroke="#523042" strokeWidth="5" />
      <path d="M232 126h114m-118 9h122" stroke="#ffe692" strokeWidth="2" />
      <g className="shot-carriage">
        <rect x="255" y="122" width="68" height="15" rx="5" fill="#234057" />
        <path d="M263 130h52" stroke="#7bcebd" strokeWidth="5" strokeDasharray="1 10" />
        <svg x="244" y="58" width="92" height="72"><Equipment machine="projector" /></svg>
        <circle className="shot-light" cx="248" cy="104" r="30" fill={glow} />
      </g>
      {ready && <g transform="translate(110 94) rotate(-9)"><CameraCard /></g>}
      <g className="shot-cat">
        <path d="m73 144 1-18 11 9h9l11-9 1 18q4 19-17 19t-16-19" fill="#ffae5c" stroke="#883d3b" strokeWidth="2" />
        <path d="M74 149q11 2 16-4 6 6 15 4-2 13-16 13t-15-13" fill="#fff0cc" />
        <path className="shot-eyes" d="M82 144v3m16-3v3" stroke="#3a2638" strokeWidth="3" />
        <path d="M87 151h6l-3 3z" fill="#9a4750" />
        <path d="M72 161q0-8-8-4l-1 5m44-1q0-8 8-4l1 5" stroke="#ffd09b" strokeWidth="6" />
      </g>
    </svg>
  );
}
