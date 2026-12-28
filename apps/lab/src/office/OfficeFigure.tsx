import { memo } from "react";
import { BotFigure } from "../BotFigure.tsx";
import type { Bot } from "../bots.ts";

// The desk and scarf identify a thread's place in the current cast. A
// character's silhouette follows a known model line, never a free seat.
function Owl() {
  return (
    <>
      <path className="leg leg-l" d="M10 50h11v8H9q-3-4 1-8Z" fill="#ffa344" />
      <path className="leg leg-r" d="M27 50h11q4 4 1 8H27Z" fill="#ffa344" />
      <g className="body" strokeLinejoin="round">
        <path d="M4 6q7 2 12 8a22 22 0 0 1 16 0q5-6 12-8l-3 16Q52 55 24 55T7 22Z" fill="#2367b3" stroke="#0c2c55" strokeWidth="2" />
        <path d="M8 14q14 0 16 9 3-8 16-9 8 20-8 26v7l-8 5-8-5v-7Q0 33 8 14" fill="#e4faff" />
        <path d="M7 37Q0 39 4 51q6-3 10-10m27-4q7 2 3 14-6-3-10-10" fill="#489fd4" stroke="#15417c" strokeWidth="1.6" />
        <g className="eyes-open">
          {[15,33].map((x) => (
            <g key={x}>
              <circle cx={x} cy="28" r="8" fill="#153555" />
              <circle cx={x} cy="28" r="4.7" fill="#77e3fa" />
              <circle cx={x} cy="28" r="3" fill="#122b52" />
              <circle cx={x+1} cy="26" r="1.6" fill="white" />
            </g>
          ))}
        </g>
        <path className="eyes-shut" d="M10 29q5 6 10 0m8 0q5 6 10 0" stroke="#134270" fill="none" strokeWidth="2.6" />
        <path d="m19 35 5-4 5 4-5 6Z" fill="#ffad41" />
        <path d="M12 40q12 7 24 0v5q-12 7-24 0Z" fill="var(--bot)" stroke="#12315d" strokeWidth="1.3" />
      </g>
    </>
  );
}

function Guide({ twins }: { twins: boolean }) {
  const coat = twins ? "#7398ff" : "#e8ad50";
  const trim = twins ? "#b8ffff" : "#fff0ac";
  return (
    <>
      <rect className="leg leg-l" x="12" y="47" width="10" height="11" rx="4" fill="#253251" />
      <rect className="leg leg-r" x="26" y="47" width="10" height="11" rx="4" fill="#253251" />
      <g className="body" strokeLinejoin="round">
        <path d="M14 36Q3 36 4 48q4 5 9-4v7q10 6 22 0v-7q5 9 9 4 1-12-10-12Z" fill={coat} stroke="#292f56" strokeWidth="1.7" />
        <rect x="15" y="39" width="18" height="10" rx="4" fill={trim} />
        <path d="M10 38q13 5 26 0l2 6q-14 4-28 0Z" fill="var(--bot)" stroke="#272944" strokeWidth="1.4" />
        <path d="M4 29Q4 9 24 9T44 29Q44 41 24 41T4 29Z" fill={coat} stroke="#292f56" strokeWidth="1.6" />
        {twins ? (
          <>
            <path d="M23 15q7-10 15-5-3 9-15 5Z" fill="#a3b5ff" />
            <path d="M24 14q-6 2-11-1 4-9 11 1Z" fill="#fff1b7" />
            <g className="twin-lights" strokeWidth="1.1" stroke="#4564b1">
              <path d="M6 3Q7 9 13 10 7 11 6 18 5 11 0 10 5 9 6 3Z" fill="#95fffb" />
              <path d="M38 0q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8Z" fill="#fff3ae" />
            </g>
          </>
        ) : (
          <g>
            <path d="M10 19q1-13 14-13t14 13" fill="#ffcd64" stroke="#714437" strokeWidth="2" />
            <rect x="2" y="17" width="44" height="5" rx="2" fill="#fff0b9" stroke="#935b40" strokeWidth="1" />
            <path d="M23 5v11" stroke="#ffeb9b" strokeWidth="5" />
          </g>
        )}
        <rect x="7" y="21" width="34" height="17" rx="8" fill="#17244b" />
        <g className="eyes-open" fill={trim}>
          <ellipse cx="17" cy="29" rx="3" ry="4.5" /><ellipse cx="31" cy="29" rx="3" ry="4.5" />
        </g>
        <path className="eyes-shut" d="M12 29q5 5 9 0m6 0q5 5 9 0" stroke={trim} fill="none" strokeWidth="2" />
      </g>
    </>
  );
}

export const OfficeFigure = memo(function OfficeFigure({ id, look, asleep }: {
  id: Bot["id"]; look?: Bot["threadLook"]; asleep?: boolean;
}) {
  if (!look) return <BotFigure bot={id} asleep={asleep} />;
  if (look === "claude" || look === "grok") return <BotFigure bot={look === "claude" ? "claude" : "grokbot"} asleep={asleep} />;
  if (look === "gpt") return <BotFigure bot="dot" skin="neon" asleep={asleep} />;
  return (
    <svg className="figure" data-bot={id} data-asleep={!!asleep} viewBox="0 0 48 60" aria-hidden="true" focusable="false">
      {look === "codex" ? <Owl /> : <Guide twins={look === "gemini"} />}
    </svg>
  );
});
