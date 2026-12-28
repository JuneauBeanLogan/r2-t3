import { useLayoutEffect, useRef } from "react";
import { Sketch } from "../flow/Sketch.tsx";
import { Proof } from "./Proof.tsx";
import type { Point } from "../office/plan.ts";
import type { Screening } from "./film.ts";

function Print({ still }: { still: ImageData }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    canvas.current?.getContext("2d")?.putImageData(still, 0, 0);
  }, [still]);
  return <canvas ref={canvas} width={still.width} height={still.height} />;
}

// Every exposed frame is sampled from the actual encode. Before there are
// frames (and for remote jobs) the desk holds a sketch of the original idea.
export function Contact({ table, take, atTable }: { table: Point; take: Screening; atTable: boolean }) {
  const { stills, brief } = take;
  const wide = brief.aspect === "16:9";
  return (
    <div className="contact" style={{ left: table.x, top: table.y }} aria-hidden="true">
      {stills.length ? (
        <div className="contact-strip" data-wide={wide}>
          {Array.from({ length: 4 }, (_, i) => {
            const still = stills[i];
            return <span key={i}>{still && <Print still={still} />}</span>;
          })}
        </div>
      ) : atTable ? (
        <div className="story-fan" data-wide={wide}>
          {[8, 78, 124].map(frame => <svg key={frame} viewBox="0 0 72 46" preserveAspectRatio="xMidYMid slice">
            <Proof brief={brief} frame={frame} />
          </svg>)}
        </div>
      ) : (
        <div className="story-sheet">
          <svg viewBox="0 0 72 46">
            {take.kind === "gemini" ? <Sketch idea={brief.idea} look={brief.style} /> : <Proof brief={brief} />}
          </svg>
          <svg className="desk-pencil" viewBox="0 0 22 84">
            <path d="M3 65V8Q3 2 9 2h4q5 0 5 6v57L11 82Z" fill="#f9d8b4" stroke="#502843" strokeWidth="2" />
            <path d="M4 10h13v54H4Z" fill="#ffb342" />
            <path d="M6 12h4v51H6Z" fill="#ffe59b" />
            <path d="M4 8q0-5 6-5t7 5v4H4Z" fill="#ec746e" />
            <path d="M8 75h6l-3 7Z" fill="#312042" />
          </svg>
        </div>
      )}
    </div>
  );
}
