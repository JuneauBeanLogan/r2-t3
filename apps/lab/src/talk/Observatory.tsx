import { memo, useId, useState, type CSSProperties } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { BOT_IDS, PROFILES, type BotId } from "../bots.ts";
import "./observatory.css";

// Each crew member has a star on the same arc as the dish's aiming line.
const bearing: Record<BotId, number> = { dot: -60, claude: -20, grokbot: 20, muse: 60 };
const sky = Array.from({ length: 104 }, (_, i) =>
  "M" + (i * 131 % 478) + " " + ((i * i * 3 + i * 47) % 159) + "v.2",
).join("");

const Telescope = memo(function Telescope() {
  const id = useId();
  const fill = (name: string) => "url(#" + id + name + ")";
  return (
    <svg viewBox="0 0 480 272" className="receiver" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id + "sky"} cx="50%" cy="83%" r="79%">
          <stop stopColor="#90f8d7" />
          <stop offset=".19" stopColor="#4eb7b5" />
          <stop offset=".46" stopColor="#205582" />
          <stop offset=".8" stopColor="#152a52" stopOpacity=".45" />
          <stop offset="1" stopColor="#142448" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + "aurora"} x2="0" y2="1">
          <stop stopColor="#7ffff4" stopOpacity="0" />
          <stop offset=".66" stopColor="#62ffe5" stopOpacity=".14" />
          <stop offset="1" stopColor="#a2fff1" stopOpacity=".6" />
        </linearGradient>
        <linearGradient id={id + "shell"} x2=".15" y2="1">
          <stop stopColor="#e2fbfb" />
          <stop offset=".28" stopColor="#97cbe6" />
          <stop offset="1" stopColor="#2b547c" />
        </linearGradient>
        <linearGradient id={id + "foot"} x2="0" y2="1">
          <stop stopColor="#0a162e" />
          <stop offset="1" stopColor="#0a162e" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M0 0H480V188H0Z" fill={fill("sky")} />
      <path d={sky} stroke="#e2f8ff" opacity=".64" strokeWidth="1.8" strokeLinecap="round" />
      <g className="sky-ribbon" fill={fill("aurora")}>
        <path d="M-50 79C54 12 126 150 240 100S450 52 540 73V0H-50Z" />
        <path d="M-50 81C54 8 110 150 240 101S450 52 540 58V49C448 15 382 10 226 47S57 4-50 10Z" opacity=".5" />
      </g>
      <g fill="none" stroke="#9eddee" transform="translate(240 152)">
        <path d="M-141 0a141 141 0 0 1 282 0" opacity=".62" />
        <path d="M-133 0a133 133 0 0 1 266 0" strokeDasharray="1 6" opacity=".6" />
        <path d="M-165 0a165 165 0 0 1 72-136M93-136a165 165 0 0 1 72 136" opacity=".18" />
        {BOT_IDS.map((bot) => (
          <g key={bot} data-star={bot} transform={"rotate(" + bearing[bot] + ") translate(0 -141)"}>
            <circle r="8" fill="#152845" />
            <path d="M-15 0H-9M9 0H15M0 10v5" />
            <path fill="#fff8d4" stroke="none" d="M0-6Q1-1 5 0Q1 1 0 6Q-1 1-5 0Q-1-1 0-6" />
          </g>
        ))}
      </g>
      <path fill="#255275" d="M0 128 47 95 77 125 117 99 138 116 156 111 201 138 296 135 330 105 354 124 417 84 460 118 480 110V187H0Z" />
      <path fill="#92cddf" d="M28 108 47 95 77 125 46 103 49 112 42 107 38 112 39 104ZM95 114 117 99 138 116 115 105 110 112 108 109ZM354 124 417 84 460 118 413 91 416 102 400 101 388 115 386 107Z" />
      <path fill="#112d4e" d="M0 115 62 136 96 128 178 149 264 159 340 151 376 137 398 139 450 110 480 117V188H0Z" />
      <path fill={fill("foot")} d="M0 141Q109 153 173 172L283 174Q370 143 480 143V251H0Z" />
      <g stroke="#0d2236" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M209 165H271L283 184H197Z" fill="#396287" />
        <path d="M221 135H259L269 173H211Z" fill="#1e405d" />
        <path d="M217 164H263M202 179H278" stroke="#77c1cf" />
        <path d="M221 169H226M231 169H236M241 169H246M251 169H256" stroke="#ffd28a" />
      </g>
      <g transform="translate(240 152)">
        <g className="dish">
          <path className="beam" d="M0-134 -18-49H18Z" fill="#bdffe9" />
          <path className="ping" d="M0-64V-130" fill="none" stroke="#fffbd1" strokeWidth="2.5" strokeLinecap="round" />
          <g stroke="#0a1a2f" strokeLinejoin="round" strokeWidth="2.5">
            <path d="M-12-4H12L7 9H-7Z" fill="#6e93bc" />
            <path d="M-51-36Q-43-7 0-3Q43-7 51-36Z" fill={fill("shell")} />
            <path d="M-23-35Q-16-9 0-3Q16-9 23-35" stroke="#376183" strokeWidth="1.5" fill="none" />
            <ellipse cy="-36" rx="51" ry="10" fill="#4386aa" stroke="#d8f5ff" />
            <ellipse cy="-36" rx="34" ry="6" fill="#295677" strokeWidth="1" />
            <path d="M-37-32 0-66 37-32M0-36V-66" fill="none" stroke="#ebfbf4" />
            <circle cy="-66" r="6" fill="#ffbb67" />
            <circle cy="-66" r="2" fill="#fffdec" stroke="none" />
          </g>
        </g>
        <circle r="10" fill="#15243b" stroke="#88b8d5" strokeWidth="2" />
        <circle r="4" fill="#ef9964" />
      </g>
      <path d="M58 209Q240 266 422 209M56 216Q240 280 424 216" stroke="#69c6dc" opacity=".4" fill="none" />
    </svg>
  );
});

export function Observatory({ tuned, visit }: { tuned?: BotId; visit: (bot: BotId) => void }) {
  const [pointing, point] = useState<BotId>();
  const target = pointing ?? tuned;
  const angle = target && { "--bearing": bearing[target] + "deg" } as CSSProperties;
  return (
    <div className="observatory" role="group" aria-label="Visit a teammate" style={angle} data-tuned={target}>
      <Telescope />
      {BOT_IDS.map((bot) => (
        <button key={bot} data-bot={bot} type="button" onClick={() => visit(bot)}
          onPointerEnter={() => point(bot)} onPointerLeave={() => point(undefined)}
          onFocus={() => point(bot)} onBlur={() => point(undefined)}
          aria-label={`Visit ${PROFILES[bot].name} in The Office`}>
          <BotFigure bot={bot} />
          <span>{PROFILES[bot].name}</span>
        </button>
      ))}
    </div>
  );
}
