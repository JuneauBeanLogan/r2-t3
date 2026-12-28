import { useId, useRef, useState } from "react";
import { Shutter } from "./Shutter.tsx";
import { useSpeech } from "../talk/useSpeech.ts";
import { fullName, IDEA_LIMIT, isBrief, WORKSPACE_IDEA_LIMIT, WRITERS, type FlowBrief, type Style, type Writer } from "./brief.ts";
import { Frames } from "./Frames.tsx";

const EXAMPLE = "um, like, a little orange cat sailing under the northern lights";

interface Props {
  brief: FlowBrief;
  writer: Writer | null;
  select: (writer: Writer | null) => void;
  update: (brief: FlowBrief) => void;
  shape: (writer: Writer | null) => void;
  look?: Style;
  preview: (style?: Style) => void;
  restore?: () => void;
}

export function Idea({ brief, writer, select, update, shape, look, preview, restore }: Props) {
  const field = useId();
  const [voice, setVoice] = useState<"off" | "ask" | "ready">("off");
  const beforeSpeech = useRef("");
  const speech = useSpeech((words) => {
    update({ ...brief, idea: [beforeSpeech.current, words].filter(Boolean).join(" ").slice(0, IDEA_LIMIT) });
  });
  const remaining = (writer === "qwen" ? WORKSPACE_IDEA_LIMIT : IDEA_LIMIT) - brief.idea.length;
  const ready = isBrief(brief) && remaining >= 0;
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
            : !brief.idea && !speech.listening && (
            <button className="flow-link" type="button" onClick={() => update({ ...brief, idea: EXAMPLE })}>
              Try an idea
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
      <Shutter action="shape" disabled={!ready}
        label={writer ? "Shape with " + WRITERS[writer] : "Shape my prompt"}
        caption={remaining < 0 ? "Shorten your idea for Qwen or use the instant guide." :
          writer === "qwen" ? "Sends to this workspace · No API fee" :
          writer ? "Sends your idea and choices to Anthropic. API charges apply." : "Built-in guide · Writes on this device"}
        left={source ? <button className="flow-link" type="button"
          aria-label={writer === "qwen" ? "Use the instant guide" : writer ? "Use the free guide" : "Use " + fullName(source)}
          onClick={() => select(writer ? null : source)}>
          <svg width="24" height="22" viewBox="0 0 24 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M3 7h17l-4.5-4.5M21 15H4l4.5 4.5" />
          </svg>
          {writer === "qwen" ? "Instant guide" : writer ? "Free guide" : fullName(source)}
        </button> : <div className="flow-source">On device</div>}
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
