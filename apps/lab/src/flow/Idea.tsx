import { useId, useRef, useState } from "react";
import { FilmShutter } from "./FilmShutter.tsx";
import type { Studio } from "../cinema/film.ts";
import { useSpeech } from "../talk/useSpeech.ts";
import { fullName, IDEA_LIMIT, isBrief, WORKSPACE_IDEA_LIMIT, WRITERS, type FlowBrief, type Style, type Writer } from "./brief.ts";
import { Frames } from "./Frames.tsx";

const EXAMPLES = [
  "um, like, a little orange cat sailing under the northern lights",
  "a washing machine in an empty laundromat at 2 a.m. starts spinning out stars",
  "a candle lights a tiny bookstore",
  "a tiny red rocket blasts into the stars at dawn",
  "a kitten wakes up a garden full of flowers",
  "a white fox leaps through the snow in a pine forest at sunset",
  "a yellow robot skateboarding down a neon street in the rain",
];

interface Props {
  brief: FlowBrief;
  writer: Writer | null;
  select: (writer: Writer | null) => void;
  update: (brief: FlowBrief) => void;
  shape: (writer: Writer | null) => void;
  project: (kind: Studio) => void;
  look?: Style;
  preview: (style?: Style) => void;
  restore?: () => void;
}

export function Idea({ brief, writer, select, update, shape, project, look, preview, restore }: Props) {
  const field = useId();
  const [voice, setVoice] = useState<"off" | "ask" | "ready">("off");
  const beforeSpeech = useRef("");
  const speech = useSpeech((words) => {
    update({ ...brief, idea: [beforeSpeech.current, words].filter(Boolean).join(" ").slice(0, IDEA_LIMIT) });
  });
  const remaining = (writer === "qwen" ? WORKSPACE_IDEA_LIMIT : IDEA_LIMIT) - brief.idea.length;
  const ready = isBrief(brief) && remaining >= 0;
  const example = EXAMPLES.indexOf(brief.idea);
  const source = __R2_FLOW__.writer;
  return (
    <form className="flow-idea" onSubmit={(e) => {
      e.preventDefault();
      speech.stop();
      if (ready) shape(writer);
    }}>
      <div className="scene-page">
        <div className="flow-label">
          <label htmlFor={field}>What’s the scene?</label>
          {restore ? <button type="button" className="flow-link" onClick={restore}>Return to my prompt</button>
            : (!brief.idea || example !== -1) && !speech.listening && (
            <button className="flow-link" type="button" onClick={() => update({ ...brief, idea: EXAMPLES[(example + 1) % EXAMPLES.length]! })}>
              {example === -1 ? "Try an idea" : "Another idea"}
            </button>
          )}
        </div>
        <div className="flow-input">
          <textarea id={field} autoComplete="off" spellCheck={false} rows={3} maxLength={IDEA_LIMIT} value={brief.idea}
            placeholder="A tiny boat, a very brave cat… A few words are enough."
            dir="auto" onChange={(e) => { speech.stop(); update({ ...brief, idea: e.target.value }); }} />
          <button type="button" className="icon-button" aria-label={speech.listening ? "Stop listening" : "Dictate using browser speech recognition"}
            aria-pressed={speech.listening} onClick={() => {
              if (voice !== "ready") return setVoice(voice === "ask" ? "off" : "ask");
              if (!speech.listening) beforeSpeech.current = brief.idea.trimEnd();
              speech.toggle();
            }}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {speech.listening ? <rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor" /> :
                <><rect x="9" y="2" width="6" height="13" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6" /></>}
            </svg>
          </button>
        </div>
        <div className="flow-options">
          <button className="flow-link" type="submit" disabled={!ready}
            aria-describedby={writer && writer !== "qwen" ? field + "-fee" : undefined}>
            <svg width="16" height="18" viewBox="0 0 18 18" stroke="currentColor" fill="none" strokeLinejoin="round" strokeWidth="1.6" aria-hidden="true">
              <path d="m2 16 1-4L13 2l3 3L6 15ZM10 5l3 3" />
            </svg>
            {writer ? "Shape with " + WRITERS[writer] : "Shape my prompt"}
          </button>
          {writer && writer !== "qwen" && <small id={field + "-fee"}>Anthropic fees apply</small>}
        </div>
        {remaining < 150 && <small className="flow-count" aria-live="polite">{remaining < 0 ? -remaining + " over" : remaining + " left"}</small>}
        {voice === "ask" && <div className="flow-confirm">
          <p>Your browser may send audio to its speech service.</p>
          <div className="flow-format">
            <button type="button" onClick={() => setVoice("off")}>Cancel</button>
            <button type="button" onClick={() => {
              beforeSpeech.current = brief.idea.trimEnd();
              setVoice("ready");
              speech.toggle();
            }}>Start dictation</button>
          </div>
        </div>}
        <p role="status" className="flow-speech">{speech.problem || (speech.listening ? "Listening with your browser…" : "")}</p>
      </div>
      <Frames value={look ?? brief.style} preview={preview} onSelect={(style) => update({ ...brief, style })} />
      <FilmShutter brief={brief} writer={writer} disabled={!ready}
        project={(kind) => { speech.stop(); if (ready) project(kind); }}
        caption={remaining < 0 ? "Shorten your idea for Qwen or use the instant guide." : undefined}
        left={source ? <button className="flow-link" type="button"
          aria-label={writer === "qwen" ? "Use the instant guide" : writer ? "Use the free guide" : "Use " + fullName(source)}
          onClick={() => select(writer ? null : source)}>
          <svg width="24" height="22" viewBox="0 0 24 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M3 7h17l-4.5-4.5M21 15H4l4.5 4.5" />
          </svg>
          {writer === "qwen" ? "Instant guide" : writer ? "Free guide" : fullName(source)}
        </button> : <div className="flow-source">{__R2_FLOW__.render ? "Local guide" : "On device"}</div>}
        right={<div className="flow-ratios" role="group" aria-label="Frame">
          {(["9:16", "16:9"] as const).map((aspect) => (
            <button type="button" key={aspect} aria-pressed={brief.aspect === aspect}
              aria-label={(aspect === "9:16" ? "Portrait " : "Wide ") + aspect} onClick={() => update({ ...brief, aspect })}>
              <span />{aspect}
            </button>
          ))}
        </div>} />
    </form>
  );
}
