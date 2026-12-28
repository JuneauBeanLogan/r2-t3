import { memo, type ReactNode } from "react";
import { BOT_IDS, type BotId } from "../bots.ts";
import { COUNTER_DEPTH, DESK, RACK, SEAT, type Plan, type Point } from "./plan.ts";

/**
 * The office, drawn like an architect's model: museum board, basswood, and one hard light from the left.
 * Each tall piece sits in its own layer, stacked by where it stands, so bots can walk behind it.
 */

function Layer({ plan, z, children }: { plan: Plan; z: number; children: ReactNode }) {
  return (
    <svg className="layer" viewBox={`0 0 ${plan.width} ${plan.height}`} style={{ zIndex: Math.round(z) }} aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

function At({ point, scale, children }: { point: Point; scale: number; children: ReactNode }) {
  return <g transform={`translate(${point.x} ${point.y}) scale(${scale})`}>{children}</g>;
}

/** Shadow of a box standing on the floor. The light comes from the windows, so it falls right and down. */
function Shadow({ point, scale, width, depth, height }: { point: Point; scale: number; width: number; depth: number; height: number }) {
  const l = -width / 2;
  const r = width / 2;
  const dx = height * 0.55;
  const dy = height * 0.22;
  return (
    <At point={point} scale={scale}>
      <path className="shadow" d={`M${l} ${-depth}H${r}L${r + dx} ${-depth + dy}V${dy}H${l + dx}L${l} 0z`} />
    </At>
  );
}

function Windows({ plan }: { plan: Plan }) {
  const { x, y, width, height, panes } = plan.windows;
  const gap = width * 0.03;
  const pane = (width - gap * (panes - 1)) / panes;
  return (
    <g>
      <defs>
        <clipPath id="panes">
          {Array.from({ length: panes }, (_, i) => (
            <rect key={i} x={x + i * (pane + gap)} y={y} width={pane} height={height} rx="2" />
          ))}
        </clipPath>
      </defs>
      <g clipPath="url(#panes)">
        <svg x={x} y={y} width={width} height={height} viewBox="0 0 318 100" preserveAspectRatio="xMidYMax slice">
          <rect width="318" height="100" fill="#dfe7e8" />
          <rect y="52" width="318" height="48" fill="#f1e6d3" />
          <circle cx="92" cy="62" r="9" fill="#f6cf85" />
          <path d="M0 78 38 52l22 14 34-34 26 26 16-10 38 26 30-44 34 40 24-18 56 40v36H0z" fill="#b4c3c9" />
          <path d="m94 32 15 15-8-1-6 6-7-8-9 3zM204 30l16 19-9-2-6 7-7-9-7 2zM262 52l12 8-7 0-5 5-7-7z" fill="#fff" />
          <path d="M0 84q80-10 160 0t158-4v20H0z" fill="#8fa39a" />
          <path d="m18 92 5-16 5 16zM30 94l4-12 4 12zM142 92l5-15 5 15zM154 94l4-11 4 11zM250 92l5-17 5 17zM264 94l4-12 4 12zM290 93l4-13 4 13z" fill="#5f7a6d" />
        </svg>
      </g>
      {Array.from({ length: panes }, (_, i) => (
        <rect key={i} className="frame" x={x + i * (pane + gap)} y={y} width={pane} height={height} rx="2" />
      ))}
    </g>
  );
}

function Sunlight({ plan }: { plan: Plan }) {
  const { x, width, panes } = plan.windows;
  const gap = width * 0.03;
  const pane = (width - gap * (panes - 1)) / panes;
  const reach = plan.wall * 1.5;
  return (
    <g fill="#fff" opacity=".5">
      {Array.from({ length: panes }, (_, i) => {
        const left = x + i * (pane + gap) + plan.wall * 0.12;
        const top = plan.wall + plan.wall * 0.08;
        return <path key={i} d={`M${left} ${top}h${pane}l${reach * 0.62} ${reach}h${-pane}z`} />;
      })}
    </g>
  );
}

function Whiteboard({ plan }: { plan: Plan }) {
  const { x, y, width, height } = plan.board;
  return (
    <g>
      <rect className="shadow" x={x + 4} y={y + 5} width={width} height={height} rx="3" />
      <rect x={x} y={y} width={width} height={height} rx="3" fill="#fff" stroke="var(--stone-side)" strokeWidth="1.5" />
      <svg x={x} y={y} width={width} height={height} viewBox={width > 200 ? "0 0 304 104" : "22 0 178 104"} preserveAspectRatio="xMidYMid meet">
        <g fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <g stroke="#2f4bd0">
            <rect x="34" y="20" width="44" height="24" rx="4" />
            <rect x="124" y="20" width="44" height="24" rx="4" />
            <path d="M84 32h32m-6-5 6 5-6 5" />
          </g>
          <path d="M146 50v14m-5-5 5 5 5-5" stroke="#0c7a68" />
          <rect x="124" y="68" width="44" height="22" rx="4" stroke="#0c7a68" />
          <path d="M36 62h34M36 71h26M36 80h30" stroke="#8b9096" />
          <path d="M202 84V24M202 84h70" stroke="#8b9096" />
          <path d="M208 76q14-2 22-16t16-14 20-20" stroke="#cf3f6b" />
        </g>
        <rect x="180" y="16" width="14" height="14" rx="1.5" fill="#f4c552" transform="rotate(-4 187 23)" />
      </svg>
      <rect x={x + width * 0.3} y={y + height} width={width * 0.4} height={height * 0.045} rx="1.5" fill="var(--stone-side)" />
    </g>
  );
}

const DESK_ITEMS: Record<BotId, ReactNode> = {
  // Rolled drawings and a set square
  dot: (
    <>
      <path d="M-56-46l22-19v19z" fill="#cfd8f5" stroke="var(--bot)" strokeWidth="1.4" strokeLinejoin="round" />
      <g>
        <rect x="26" y="-56" width="34" height="7" rx="3.5" fill="#fff" stroke="var(--stone-side)" />
        <rect x="30" y="-63" width="30" height="7" rx="3.5" fill="#fff" stroke="var(--stone-side)" />
        <path d="M40-56v7M44-63v7" stroke="var(--bot)" strokeWidth="2.4" />
      </g>
    </>
  ),
  // Books and a cup of tea
  claude: (
    <>
      <rect x="-60" y="-54" width="32" height="7" rx="1.5" fill="var(--bot)" />
      <rect x="-57" y="-61" width="28" height="7" rx="1.5" fill="#f1e8dc" stroke="var(--stone-side)" />
      <rect x="-59" y="-67" width="26" height="6" rx="1.5" fill="var(--bot-deep)" />
      <Cup x={42} />
    </>
  ),
  // A second screen and a model rocket
  grokbot: (
    <>
      <rect x="27" y="-90" width="34" height="24" rx="2.5" fill="var(--graphite)" />
      <path d="M44-66v8M36-57h16" stroke="var(--graphite)" strokeWidth="3" strokeLinecap="round" />
      <path d="M-46-46v-12q0-9 5-14 5 5 5 14v12zM-46-54l-5 8h5zM-36-54l5 8h-5z" fill="var(--bot)" />
      <circle cx="-41" cy="-59" r="2" fill="#fff" />
    </>
  ),
  // A jar of brushes and paint swatches
  muse: (
    <>
      <path d="M-50-62l-4-16M-46-62v-20M-42-62l4-15" stroke="#b98c55" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M-54.5-78l-1-5M-46-82v-5M-37.6-77l1.6-5" stroke="var(--bot)" strokeWidth="4" strokeLinecap="round" />
      <path d="M-53-64h14l-1.5 17h-11z" fill="#fff" stroke="var(--stone-side)" />
      <rect x="28" y="-62" width="10" height="12" rx="1.5" fill="var(--bot)" />
      <rect x="39" y="-62" width="10" height="12" rx="1.5" fill="#f4c552" />
      <rect x="50" y="-62" width="10" height="12" rx="1.5" fill="#9fd3e6" />
    </>
  ),
};

function Cup({ x }: { x: number }) {
  return (
    <g>
      <path d={`M${x + 5}-58q7 0 6 5t-8 3`} fill="none" stroke="var(--stone-side)" strokeWidth="2" />
      <path d={`M${x - 6}-61h12v9a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4z`} fill="#fff" stroke="var(--stone-side)" />
    </g>
  );
}

function Desk({ bot }: { bot: BotId }) {
  const { width: w, depth: d, height: h } = DESK;
  return (
    <g data-bot={bot}>
      <path d={`M${-w / 2 + 6} ${-h + 6}V-1M${w / 2 - 6} ${-h + 6}V-1`} stroke="var(--wood-deep)" strokeWidth="6" strokeLinecap="round" />
      <rect x={-w / 2} y={-h - 4} width={w} height="13" rx="4" fill="var(--wood-side)" />
      <rect x={-w / 2} y={-h - d} width={w} height={d} rx="5" fill="var(--wood)" />
      <path d={`M${-w / 2 + 8} ${-h - d + 13}h${w - 16}M${-w / 2 + 8} ${-h - 11}h${w - 16}`} stroke="var(--wood-side)" strokeWidth="1" opacity=".45" />
      {DESK_ITEMS[bot]}
      <path d="M-20-45h40l3 5h-46z" fill="var(--stone-side)" />
      <rect x="-18" y="-66" width="36" height="22" rx="3" fill="var(--graphite)" />
      <circle cx="0" cy="-55" r="3.2" fill="var(--bot)" />
    </g>
  );
}

function Chair() {
  return (
    <g>
      <path d="M0-14V-3M-10-2h20" stroke="var(--graphite)" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="-21" y="-46" width="42" height="34" rx="9" fill="var(--stone)" stroke="var(--stone-side)" strokeWidth="1.4" />
    </g>
  );
}

function WarTable({ plan }: { plan: Plan }) {
  const { x, y, width, depth } = plan.table;
  const f = plan.furniture;
  const height = 27 * f;
  const top = y - depth - height;
  const round = depth * 0.46;
  return (
    <g>
      <path
        d={`M${x - width * 0.26} ${y - depth * 0.4}V${y - 4 * f}M${x + width * 0.26} ${y - depth * 0.4}V${y - 4 * f}`}
        stroke="var(--wood-deep)"
        strokeWidth={13 * f}
        strokeLinecap="round"
      />
      <rect x={x - width / 2} y={top + 9 * f} width={width} height={depth} rx={round} fill="var(--wood-side)" />
      <rect x={x - width / 2} y={top} width={width} height={depth} rx={round} fill="var(--wood)" />
      <svg x={x - width / 2} y={top} width={width} height={depth} viewBox="0 0 316 104" preserveAspectRatio="xMidYMid meet">
        <g strokeWidth="1.5">
          <path d="M112 34h92l8 44H104z" fill="#fff" stroke="var(--stone-side)" />
          <path d="M126 44h30v18h-32zM164 44h26l2 10h-27zM166 60h28l2 9h-29z" fill="none" stroke="#2f4bd0" strokeWidth="1.8" opacity=".7" />
          <path d="m56 40 26-5 5 25-26 5z" fill="#fff" stroke="var(--stone-side)" />
          <path d="m63 46 14-3M64 52l14-3M66 58l9-2" stroke="#a5a9ad" strokeWidth="1.8" />
          <path d="m232 38 22 4-4 22-22-4z" fill="#f4c552" />
          <path d="m262 50 16 3-3 15-16-3z" fill="#f1b3c4" />
        </g>
      </svg>
    </g>
  );
}

function Counter({ width }: { width: number }) {
  const l = -width / 2;
  const h = 40;
  const d = COUNTER_DEPTH;
  return (
    <g>
      <rect x={l} y={-h} width={width} height={h} rx="2" fill="var(--wood-side)" />
      <path d={`M${l + width / 3}-${h - 6}V-4M${l + (width * 2) / 3}-${h - 6}V-4`} stroke="var(--wood-deep)" strokeWidth="1.4" />
      <rect x={l - 2} y={-h - d} width={width + 4} height={d + 4} rx="3" fill="var(--stone)" stroke="var(--stone-side)" strokeWidth="1.2" />
      <g transform={`translate(${l + 28} ${-h - 8})`}>
        <rect x="-19" y="-44" width="38" height="16" rx="3" fill="var(--graphite)" />
        <rect x="-19" y="-30" width="10" height="26" fill="var(--graphite)" />
        <rect x="-21" y="-6" width="42" height="6" rx="2" fill="var(--graphite)" />
        <path d="M5-28v6" stroke="#9aa0a6" strokeWidth="4" />
        <path d="M0-17h10l-1 10H1z" fill="#fff" />
        <circle cx="12" cy="-36" r="2.2" fill="#f4c552" />
        <path className="steam" d="M3-48q-4-5 0-9t0-9M10-48q-4-5 0-9t0-9" stroke="#b9bcc0" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      </g>
      {width > 100 ? (
        <g transform={`translate(0 ${-h - 10})`}>
          <path d="M6-10h12v8a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zM22-10h12v8a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3z" fill="#fff" stroke="var(--stone-side)" />
          <path d="M50 0q-3-13 9-13t9 13z" fill="#e6a857" />
          <path d="M46 0h26" stroke="var(--wood-deep)" strokeWidth="3" strokeLinecap="round" />
        </g>
      ) : null}
    </g>
  );
}

function Rack() {
  const { width: w, height: h, depth: d } = RACK;
  return (
    <g>
      <rect x={-w / 2} y={-h - d * 0.5} width={w} height={d} rx="3" fill="#565a60" />
      <rect x={-w / 2} y={-h} width={w} height={h} rx="3" fill="var(--graphite)" />
      {[0, 1, 2, 3, 4].map((row) => (
        <g key={row} transform={`translate(${-w / 2 + 5} ${-h + 8 + row * 20})`}>
          <rect width={w - 10} height="14" rx="2" fill="#4a4e54" />
          <circle className="led" cx="6" cy="7" r="1.9" fill="#6fd3a8" style={{ animationDelay: `${row * -0.7}s` }} />
          <path d="M14 7h20" stroke="#6b7077" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
}

function Plant() {
  return (
    <g>
      <g fill="#6d8f74">
        <path d="M0-20q-26-10-22-38 22 6 22 38z" />
        <path d="M0-20q26-12 21-42-22 8-21 42z" fill="#7fa186" />
        <path d="M0-18q-12-28 1-56 13 28-1 56z" fill="#5c7d64" />
      </g>
      <path d="M-12-22h24l-3 20a3 3 0 0 1-3 2H-6a3 3 0 0 1-3-2z" fill="#fff" stroke="var(--stone-side)" strokeWidth="1.4" />
    </g>
  );
}

function Shell({ plan }: { plan: Plan }) {
  const { width, height, wall, furniture: f, table } = plan;
  const joint = width > 600 ? 124 : 65;
  const base = width > 600 ? 9 : 6;
  return (
    <>
      <rect width={width} height={height} fill="var(--stone-side)" />
      <rect y={wall} width={width} height={height - wall - base} fill="var(--floor)" />
      <g stroke="var(--joint)" strokeWidth="1">
        {Array.from({ length: Math.ceil(width / joint) - 1 }, (_, i) => (
          <path key={`x${i}`} d={`M${(i + 1) * joint} ${wall}V${height - base}`} />
        ))}
        {Array.from({ length: Math.ceil((height - wall) / joint) }, (_, i) => (
          <path key={`y${i}`} d={`M0 ${wall + (i + 0.6) * joint}H${width}`} />
        ))}
      </g>
      <rect width={width} height={wall} fill="var(--wall)" />
      <rect y={wall - 5 * f} width={width} height={5 * f} fill="var(--stone-side)" opacity=".6" />
      <Sunlight plan={plan} />
      <Windows plan={plan} />
      <Whiteboard plan={plan} />
      <rect
        x={table.x - table.width * 0.68}
        y={table.y - table.depth * 1.45}
        width={table.width * 1.36}
        height={table.depth * 1.85}
        rx={table.depth * 0.3}
        fill="var(--rug)"
      />
      {BOT_IDS.map((bot) => {
        const desk = plan.desks[bot];
        return (
          <rect
            key={bot}
            data-bot={bot}
            className="desk-mat"
            x={desk.x - 82 * f}
            y={desk.y - 72 * f}
            width={164 * f}
            height={86 * f}
            rx={10 * f}
          />
        );
      })}
      {BOT_IDS.map((bot) => (
        <Shadow key={bot} point={plan.desks[bot]} scale={f} {...DESK} />
      ))}
      <Shadow point={plan.table} scale={1} width={table.width * 0.9} depth={table.depth * 0.8} height={28 * f} />
      <Shadow point={plan.counter} scale={1} width={plan.counter.width} depth={COUNTER_DEPTH * f} height={40 * f} />
      <Shadow point={plan.rack} scale={f} width={RACK.width} depth={RACK.depth} height={60} />
      {plan.plants.map((plant) => (
        <Shadow key={plant.x} point={plant} scale={f} width={20} depth={8} height={40} />
      ))}
    </>
  );
}

export const Room = memo(function Room({ plan }: { plan: Plan }) {
  const f = plan.furniture;
  return (
    <>
      <Layer plan={plan} z={0}>
        <Shell plan={plan} />
      </Layer>
      <Layer plan={plan} z={plan.counter.y}>
        <At point={plan.counter} scale={f}>
          <Counter width={plan.counter.width / f} />
        </At>
        <At point={plan.rack} scale={f}>
          <Rack />
        </At>
      </Layer>
      {plan.plants.map((plant) => (
        <Layer key={plant.x} plan={plan} z={plant.y}>
          <At point={plant} scale={f}>
            <Plant />
          </At>
        </Layer>
      ))}
      {BOT_IDS.map((bot) => {
        const desk = plan.desks[bot];
        const seat = { x: desk.x, y: desk.y - (SEAT + 2) * f };
        return (
          <Layer key={`chair-${bot}`} plan={plan} z={seat.y - 3}>
            <At point={seat} scale={f}>
              <Chair />
            </At>
          </Layer>
        );
      })}
      {BOT_IDS.map((bot) => (
        <Layer key={bot} plan={plan} z={plan.desks[bot].y}>
          <At point={plan.desks[bot]} scale={f}>
            <Desk bot={bot} />
          </At>
        </Layer>
      ))}
      <Layer plan={plan} z={plan.table.y}>
        <WarTable plan={plan} />
      </Layer>
    </>
  );
});
