import type { Model, Run } from "./projects.ts";
import "./props.css";

const DRAWING: Record<Model, string> = {
  rocket: "M-6 10Q-10-5 0-16Q10-5 6 10Z M-7 0L-13 12-6 8M7 0L13 12 6 8M-3-3a3 3 0 1 0 6 0 3 3 0 1 0-6 0M-2 13v3m4-3v3",
  garden: "M-14 3h28l-3 10h-22z M0 3v-11q6-11 13-7Q12-5 0-8Q-6-18-13-15q1 11 13 7",
  print: "M-19-12h38v24h-38z M-18 7l8-10 5 6 7-9L17 9 M12-6v4m-2-2h4",
  film: "M-17 3h34l-6 9h-20z M-2 3V-15l14 13H-2 M-6-10l-7 10h7z M-18 15q5-3 9 0t9 0 9 0 9 0",
  note: "M-19-2L19-14 0 15-7 2Z M19-14L-7 2 M0 15l4-10 7 3 8-22",
};

export function Sketch({ model }: { model: Model }) {
  return <path className="project-sketch" d={DRAWING[model]} pathLength={100} stroke="currentColor"
    fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />;
}

export function Blueprint({ model }: { model: Model }) {
  return (
    <g transform="translate(0 -19) rotate(-6)">
      <rect x="-37" y="-20" width="74" height="42" rx="4" fill="#744040" opacity=".4" />
      <rect x="-36" y="-22" width="72" height="41" rx="3" fill="#2d629c" stroke="#9dddff" strokeWidth="1.6" />
      <path d="M-31-13h18m-18 4h12m-12 4h7M17 10h13m-13 4h9M0-21v40M-36-1h72" stroke="#a5ddfa" opacity=".6" strokeWidth=".8" />
      <g color="#e4ffff"><Sketch model={model} /></g>
      <rect x="30" y="-23" width="7" height="44" rx="3" fill="#bce6fd" />
      <ellipse cx="33.5" cy="20" rx="3" ry="2" fill="#193d70" />
    </g>
  );
}

function Tool({ tool }: { tool: string }) {
  switch (tool) {
    case "brush": return (
      <>
        <path d="M-1 3 1-18Q3-23 5-18L3 4Z" fill="#ffbd4a" stroke="#6a3543" />
        <path d="M-2-1h6v6h-6z" fill="#b8e7ed" stroke="#43647b" />
        <path d="M-2 4q-5 4-5 11 12 0 11-10Z" fill="#fa6647" stroke="#912d4e" />
        <path d="M-4 11l4-4" stroke="#ffc79d" strokeWidth="2" />
      </>
    );
    case "seed": return (
      <g transform="rotate(-10)">
        <rect x="-10" y="-15" width="20" height="28" rx="2" fill="#f3e4bb" stroke="#945331" />
        <path d="M-10-12h20m-20 22h20" stroke="#ffab55" strokeWidth="4" />
        <path d="M0 7V-1Q1-8 7-6T0-1Q-8-11-7-4q1 5 7 3" stroke="#20654e" fill="#73bf59" strokeWidth="1.4" />
      </g>
    );
    case "glass": return (
      <>
        <path d="M4 5l10 11" stroke="#56324a" strokeWidth="7" strokeLinecap="round" />
        <path d="M4 5l10 11" stroke="#e48c4b" strokeWidth="4" strokeLinecap="round" />
        <circle cx="-2" cy="-3" r="11" fill="#a2ffff" fillOpacity=".5" stroke="#254b63" strokeWidth="4" />
        <circle cx="-2" cy="-3" r="12" fill="none" stroke="#ffcd65" strokeWidth="2" />
        <path d="M-9-4Q-8-9-4-9" stroke="white" strokeLinecap="round" strokeWidth="2.4" fill="none" />
      </>
    );
    case "can": return (
      <g transform="rotate(-24)" stroke="#185065" strokeWidth="1.5">
        <circle cx="11" cy="-1" r="6" fill="none" strokeWidth="4" />
        <path d="M-9 6l-11-12 3-2 8 6v-8h20v21h-20z" fill="#6cd0cb" />
        <path d="M-20-4l5-7" stroke="#f7b960" strokeWidth="4" strokeLinecap="round" />
        <path d="M-6-4h14M-6 6h14" stroke="#cefff1" strokeLinecap="round" />
      </g>
    );
    case "power": return (
      <>
        <rect x="-9" y="-13" width="18" height="26" rx="5" fill="#42596e" stroke="#1e2838" strokeWidth="2" />
        <path d="M-3-13v-4h6v4" stroke="#a7c9d5" strokeWidth="3" />
        <path d="M1-9l-7 11h5v8L6-2H1z" fill="#ffed71" />
      </>
    );
    case "star": return <path d="M0-15L4-4 15 0 4 4 0 15-4 4-15 0-4-4Z" fill="#fff6af" stroke="#fca040" strokeWidth="2" />;
    default: return (
      <g transform="rotate(24)" stroke="#744445" strokeLinejoin="round">
        <rect x="-4" y="-16" width="8" height="25" rx="2" fill="#ffc247" />
        <path d="M-4-15h8v5h-8z" fill="#ff7079" />
        <path d="M-4 9l4 8 4-8z" fill="#fff6cf" />
        <path d="M-1 1v-8" stroke="#fff4ae" strokeWidth="2" />
      </g>
    );
  }
}

const KITS = {
  rocket: ["pencil", "brush", "glass", "power"],
  garden: ["pencil", "seed", "glass", "can"],
  print: ["pencil", "brush", "brush", "star"],
  film: ["pencil", "brush", "star", "power"],
  note: ["pencil", "pencil", "glass", null],
};

export function Carry({ run }: { run: Run }) {
  const tool = KITS[run.project][run.step];
  if (!tool) return null;
  return (
    <svg className="carried" key={run.step} viewBox="-22 -22 44 44" aria-hidden="true">
      <Tool tool={tool} />
    </svg>
  );
}

export function ToolInUse({ run }: { run: Run }) {
  const tool = KITS[run.project][run.step];
  if (!tool || run.step === 0) return null;
  return (
    <g key={run.step} className="in-use" data-tool={tool}>
      <Tool tool={tool} />
    </g>
  );
}
