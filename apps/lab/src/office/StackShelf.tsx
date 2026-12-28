import { useId } from "react";
import { Equipment } from "./Equipment.tsx";
import { toolFor, toolLabel, type Machine, type Stack } from "./stack.ts";

export type CustomTool = { name: string; machine: Machine };

/** The same three tools as the office shelf, under a movable work light. */
export function StackShelf({ pins, slot, select, preview }: {
  pins: Stack; slot: number; select: (slot: number) => void; preview?: CustomTool;
}) {
  return (
    <div className="stack-slots" role="group" aria-label="Tool slots">
      <Workbench slot={slot} />
      {pins.map((pin, index) => {
        const active = index === slot;
        const draft = active && preview;
        const item = draft || toolFor(pin);
        const label = draft ? toolLabel(draft.name) || "Your tool" : item?.name ?? "Slot " + (index + 1);
        return (
          <button type="button" key={index} aria-pressed={active} onClick={() => select(index)}>
            {item ? <Equipment key={item.machine} machine={item.machine} /> : <span aria-hidden="true">+</span>}
            <bdi>{label}</bdi>
          </button>
        );
      })}
    </div>
  );
}

function Workbench({ slot }: { slot: number }) {
  const id = useId();
  return (
    <svg className="workbench" viewBox="0 0 360 160" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id + "beam"} x2="0" y2="1">
          <stop stopColor="#fff8c1" stopOpacity=".52" />
          <stop offset=".58" stopColor="#ffcf72" stopOpacity=".12" />
          <stop offset="1" stopColor="#ffd29d" stopOpacity=".24" />
        </linearGradient>
        <linearGradient id={id + "wood"} x2="0" y2="1">
          <stop stopColor="#a85f42" /><stop offset="1" stopColor="#5a353d" />
        </linearGradient>
        <radialGradient id={id + "warm"}>
          <stop stopColor="#fff6d6" /><stop offset="1" stopColor="#ffa03f" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* A shallow arc of latitude behind the equipment. */}
      <g fill="none" stroke="#a6d8ea">
        <path d="M8 115Q180-57 352 115M13 119Q180-44 347 119" opacity=".15" />
        <path d="M8 123Q180-44 352 123" opacity=".5" strokeDasharray="1 8" />
        <path d="M116 8V117M244 8V117" opacity=".13" strokeDasharray="4 4" />
        <path d="M24 8H336" stroke="#3f5364" strokeWidth="4" />
        <path d="M25 7H335" stroke="#e5cc9f" />
      </g>
      <g stroke="#271b32" strokeLinejoin="round">
        <path d="M28 8V3H17L12 8 17 13H28ZM332 8V3H343L348 8 343 13H332Z" fill="#c5894c" />
        <path d="M20 8H25M335 8H340" stroke="#fff1b8" />
        <path d="M36 139v19h11l20-19M324 139v19h-11l-20-19" fill="#74444a" strokeWidth="2" />
        <path d="M40 144v9h4l11-9M320 144v9h-4l-11-9" fill="#cea262" />
        <path d="M16 117H344L357 134H3Z" fill="#bb7f57" />
        <path d="M14 121H346M10 126H350M7 131H353" stroke="#efb774" />
        <path d="M3 134H357V144L349 147H11L3 144Z" fill={"url(#" + id + "wood)"} />
        <path d="M5 134H355" stroke="#ffcc88" strokeWidth="2" />
        <path d="M17 139H92M130 143H195M218 139H308" stroke="#e8ac67" opacity=".4" />
        {[13, 120, 240, 347].map((x) => (
          <g key={x} transform={"translate(" + x + " 140)"}>
            <path d="M-4-6H4V7H-4Z" fill="#dfa255" />
            <circle r="1.5" fill="#ffe796" />
          </g>
        ))}
      </g>
      <g className="work-light" style={{ transform: "translateX(" + slot * 120 + "px)" }}>
        <ellipse cx="60" cy="125" rx="59" ry="8" fill={"url(#" + id + "warm)"} />
        <path d="M44 36H76L119 125Q60 133 1 125Z" fill={"url(#" + id + "beam)"} />
        <g stroke="#272139" strokeWidth="1.7" strokeLinejoin="round">
          <path d="M56 8H64V24H56Z" fill="#d2a068" />
          <rect x="50" y="3" width="20" height="11" rx="3" fill="#207883" />
          <circle cx="60" cy="8" r="3" fill="#a1ffdc" />
          <path d="M42 37L46 30 53 25V20H67V25L74 30 78 37Z" fill="#e5974d" />
          <path d="M54 25H66M48 31H71" stroke="#ffe9a2" />
          <ellipse cx="60" cy="37" rx="18" ry="3.2" fill="#fffbd6" />
        </g>
        <ellipse cx="60" cy="39" rx="38" ry="15" fill={"url(#" + id + "warm)"} opacity=".5" />
      </g>
    </svg>
  );
}
