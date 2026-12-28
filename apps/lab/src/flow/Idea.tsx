import { useId, useRef, useState } from "react";
import { NightSail } from "../office/Film.tsx";
import { useSpeech } from "../talk/useSpeech.ts";
import { fullName, IDEA_LIMIT, isBrief, STYLES, WORKSPACE_IDEA_LIMIT, WRITERS, type FlowBrief, type Writer } from "./brief.ts";
import { Frames } from "./Frames.tsx";

const EXAMPLE = "um, like, a little orange cat sailing under the northern lights";

interface Props {
  brief: FlowBrief;
  writer: Writer | null;
  select: (writer: Writer | null) => void;
  update: (brief: FlowBrief) => void;
  shape: (writer: Writer | null) => void;
  play?: () => void;
  queued: boolean;
  restore?: () => void;
}

export function Idea({ brief, writer, select, update, shape, play, queued, restore }: Props) {
  const field = useId();
  const [voice, setVoice] = useState<"off" | "ask" | "ready">("off");
  const beforeSpeech = useRef("");
  const speech = useSpeech((words) => {
    update({ ...brief, idea: [beforeSpeech.current, words].filter(Boolean).join(" ").slice(0, IDEA_LIMIT) });
  });
  const remaining = (writer === "qwen" ? WORKSPACE_IDEA_LIMIT : IDEA_LIMIT) - brief.idea.length;
  const ready = isBrief(brief) && remaining >= 0;
  return (
    <form className="flow-idea" onSubmit={(e) => {
      e.preventDefault();
      speech.stop();
      if (ready) shape(writer);
    }}>
      <div>
        <div className="flow-label">
          <label htmlFor={field}>What’s the scene?</label>
          {!brief.idea && !speech.listening && (
            <button className="flow-link" type="button" onClick={() => update({ ...brief, idea: EXAMPLE })}>
              Try an idea
            </button>
          )}
          {remaining < 150 && <small aria-live="polite">{remaining < 0 ? -remaining + " over" : remaining + " left"}</small>}
        </div>
        <div className="flow-input">
          <textarea id={field} autoComplete="off" spellCheck={false} rows={3} maxLength={IDEA_LIMIT} value={brief.idea}
            placeholder="A tiny boat, a very brave cat… A few messy words are enough."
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
      <div>
        <div className="flow-caption"><span>Look</span><span>{STYLES[brief.style]}</span></div>
        <Frames value={brief.style} onSelect={(style) => update({ ...brief, style })} />
      </div>
      <div className="flow-format" role="group" aria-label="Frame">
        {(["9:16", "16:9"] as const).map((aspect) => (
          <button type="button" key={aspect} aria-pressed={brief.aspect === aspect} onClick={() => update({ ...brief, aspect })}>
            <span aria-hidden="true" />{aspect === "9:16" ? "Portrait" : "Wide"} <small>{aspect}</small>
          </button>
        ))}
      </div>
      <div className="flow-go">
        <button type="submit" className="flow-primary" disabled={!ready}>
          {writer ? "Shape with " + WRITERS[writer] : "Shape my prompt"}
          <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 10h14M11 4l6 6-6 6" />
          </svg>
        </button>
        <p>{remaining < 0 ? "Shorten your idea for Qwen or use the instant guide." :
          writer === "qwen" ? "Sends your idea to this workspace · No API fee" :
          writer ? "Sends your idea and choices to Anthropic. API charges apply." : "Built-in guide · Writes on this device"}</p>
        {__R2_FLOW__.writer && <button className="flow-link" type="button"
          onClick={() => select(writer ? null : __R2_FLOW__.writer)}>
          {writer === "qwen" ? "Use the instant guide" : writer ? "Use the free guide" : "Use " + fullName(__R2_FLOW__.writer)}
        </button>}
        {restore && <button className="flow-link" type="button" onClick={restore}>Return to my prompt</button>}
      </div>
      {play && (
        <button className="flow-sample" type="button" onClick={play}>
          <NightSail captain />
          <span>{queued ? "Queue" : "Watch"} the office short<small>Moonlight Sail · Local demo</small></span>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 2v16l14-8Z" /></svg>
        </button>
      )}
    </form>
  );
}
