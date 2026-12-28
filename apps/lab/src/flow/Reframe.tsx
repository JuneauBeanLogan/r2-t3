import { useState } from "react";
import type { Treatment } from "./draft.ts";
import { framing } from "./framing.ts";
import { changeCamera, placements, positions, type Placement } from "./placement.ts";
import { useScrub } from "./useScrub.ts";
import { Viewfinder } from "./Viewfinder.tsx";
import "./reframe.css";

const names = { left: "Left third", center: "Center", right: "Right third" };

export function Reframe({ result, change }: { result: Treatment; change: (next: Treatment) => void }) {
  const options = positions(result);
  const [preview, show] = useState<Placement>();
  const place = (side: Placement) => {
    if (options) change(changeCamera(result, options[side]));
  };
  const scrub = useScrub(placements, show, place);
  const note = preview && options ? options[preview] : result.camera!;
  const selected = framing(note)?.x;
  const reset = result.originalCamera && changeCamera(result, result.originalCamera);
  return <>
    <div className="replay" data-adjustable={!!options}>
      <Viewfinder brief={result.source} note={note} />
      {options && (
        <div className="focus-points" role="group" aria-label="Place the subject" {...scrub}>
          {placements.map(side => (
            <button type="button" key={side} aria-pressed={selected === side} aria-label={names[side]}
              onClick={() => place(side)}>
              <span>{side}</span>
            </button>
          ))}
        </div>
      )}
    </div>
    {reset && reset !== result && <button type="button" className="reset-frame" onClick={() => change(reset)}>
      ↶ Reset
    </button>}
    <span className="visually-hidden" role="status">{result.camera}</span>
  </>;
}
