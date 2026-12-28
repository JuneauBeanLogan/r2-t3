import { useEffect, useState } from "react";
import type { FlowBrief } from "../flow/brief.ts";
import { Sketch } from "../flow/Sketch.tsx";
import { storyboard } from "./story.ts";

// The wall print is small enough for a single scaled frame. Wait for
// a pause in typing. A failed import or private canvas leaves the sketch
// intact, and nothing gets sent to the writer until the user asks.
export function Proof({ brief, frame }: { brief: FlowBrief; frame?: number }) {
  const { idea, style, aspect } = brief;
  const [negative, setNegative] = useState<{ key: string; image: string }>();
  const key = frame + "/" + aspect + "/" + style + "/" + idea;
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const story = storyboard({ text: idea, source: brief, writer: null });
      if (story.scene === "title" && frame === undefined) return;
      void import("./draw.ts").then(({ camera }) => {
        if (!active) return;
        const card = document.createElement("canvas");
        card.width = story.w / 5;
        card.height = story.h / 5;
        const ctx = card.getContext("2d", { alpha: false });
        if (!ctx) return;
        ctx.scale(.2, .2);
        camera(ctx, story)(frame ?? (story.scene === "journey" ? 78 : 52));
        setNegative({ key, image: card.toDataURL("image/jpeg", .92) });
      }).catch(() => {});
    }, frame === undefined ? 275 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [key]);
  if (negative?.key !== key) return <Sketch look={style} idea={idea} />;
  return <image className="film-proof" data-look={style} href={negative.image} width="72" height="46"
    preserveAspectRatio={aspect === "9:16" ? "xMidYMid meet" : "xMidYMid slice"} />;
}
