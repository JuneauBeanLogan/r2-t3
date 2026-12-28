import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Studio } from "../cinema/film.ts";
import { storyboard, subjectName } from "../cinema/story.ts";
import type { FlowBrief, Writer } from "./brief.ts";
import { fullName } from "./brief.ts";
import type { Treatment } from "./draft.ts";
import { Shutter } from "./Shutter.tsx";

interface Props {
  brief: FlowBrief;
  writer?: Writer | null;
  result?: Treatment;
  disabled: boolean;
  left: ReactNode;
  right: ReactNode;
  project: (kind: Studio) => void;
  replay?: () => void;
  caption?: string;
}

export function FilmShutter({ brief, result, writer, disabled, project, left, right, replay, caption }: Props) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const [confirm, setConfirm] = useState(false);
  const paid = __R2_FLOW__.render && !result?.clip;
  const claude = writer && writer !== "qwen";
  const story = storyboard(result ?? { source: brief, writer: null, text: brief.idea });
  const { scene } = story;
  const illustration = !brief.idea.trim() ? "Illustrated short" : subjectName(story) + (scene === "title" ? "" : " illustration");
  const writing = claude ? fullName(writer) + " · Anthropic charges apply" : writer ? "Workspace Qwen" : "Built-in guide";
  const label = paid ? "Render here with Gemini…" : replay ? "Replay in office"
    : claude ? "Film with " + fullName(writer)
    : scene === "title" && brief.idea.trim() ? "Animate title" : "Make film";
  const cost = "6s · About $0.42 + token fees";
  const about = paid ? cost + (claude ? " + Anthropic fees" : "")
    : result?.clip ? "Save before a new take or reload · Replay is free"
    : replay ? "Plays your last film · No new charge" : result ? illustration + " · 6s on this device" : writing + " · " + illustration + " · 6s";

  // Any change to the approved draft or writer invalidates confirmation.
  useLayoutEffect(() => setConfirm(false), [result, brief, writer]);
  useLayoutEffect(() => {
    if (confirm) {
      cancel.current?.focus({ preventScroll: true });
      cancel.current?.scrollIntoView({ block: "center" });
    }
  }, [confirm]);
  if (paid && confirm) return (
    <div className="flow-confirm" role="group" aria-label="Confirm video generation" aria-describedby={id}>
      <p id={id}>
        {claude ? "Send the idea to " + fullName(writer) + " (Anthropic fees apply), then send its prompt"
          : result ? "Send this prompt" : "Send the built-in guide’s prompt"} to Google’s{" "}
        <a target="_blank" rel="noopener noreferrer" href="https://aistudio.google.com/docs/pricing#gemini-omni-1.2-flash">Gemini API</a>{" "}
        for one 6s, 720p video with sound. About $0.42 plus tokens. Billed separately from Flow. Stopping may still cost money.
      </p>
      <div className="flow-format">
        <button ref={cancel} type="button" onClick={() => setConfirm(false)}>Cancel</button>
        <button type="button" onClick={() => project("gemini")} disabled={disabled}>Pay &amp; render</button>
      </div>
    </div>
  );
  return (
    <Shutter action="film" disabled={disabled} label={label} left={left} right={right}
      caption={caption ?? about} onClick={paid ? () => setConfirm(true) : replay ?? (() => project("studio"))} />
  );
}
