import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { FLOW_URL, fullName, PROMPT_LIMIT, STYLES } from "./brief.ts";
import { transfer, type Handoff } from "./client.ts";
import type { Draft } from "./draft.ts";
import { CameraCard } from "./Frames.tsx";

const messages: Record<Handoff, string> = {
  manual: "Copy the selected text, then open Flow.",
  copied: "Copied. Paste into a video project in Flow and tap Generate.",
  blocked: "Copied. Tap Open Flow to continue.",
  opened: "Copied. Paste it into your Flow project and tap Generate.",
};

function Clip({ blob }: { blob: Blob }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return (
    <div className="flow-clip">
      <video aria-label="Gemini video" src={src} controls playsInline preload="metadata" />
      <a href={src} download="R2-T3.mp4">Save video</a>
      <p>Save before refreshing or starting a new draft.</p>
    </div>
  );
}

interface Props {
  result: NonNullable<Draft["result"]>;
  change: (text: string) => void;
  back: () => void;
  render: () => void;
}

export function Review({ result: { text, source, writer, clip }, back, change, render }: Props) {
  const field = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const copying = useRef<AbortController | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState<Handoff>();
  const [confirm, setConfirm] = useState(false);
  const valid = !!text.trim() && text.length <= PROMPT_LIMIT;
  useLayoutEffect(() => () => copying.current?.abort(), []);
  useLayoutEffect(() => {
    if (confirm) {
      cancel.current?.focus({ preventScroll: true });
      cancel.current?.scrollIntoView({ block: "nearest" });
    }
  }, [confirm]);

  async function copy(open: boolean) {
    if (copying.current || !valid) return;
    const controller = new AbortController();
    copying.current = controller;
    const result = await transfer(text.trim(), open, controller.signal);
    if (controller.signal.aborted) return;
    copying.current = null;
    setMessage(result);
    if (result === "manual") {
      area.current?.focus();
      area.current?.select();
      area.current?.setSelectionRange(0, text.length);
    }
  }

  return (
    <div className="flow-review">
      <div className="flow-label">
        <button className="flow-link" type="button" onClick={back}>‹ Edit idea</button>
        <small>{source.style === "auto" ? "" : STYLES[source.style] + " · "}{source.aspect}</small>
      </div>
      {clip && <Clip blob={clip} />}
      <div>
        <div className="flow-label">
          <label htmlFor={field}>
            <svg width="29" height="26" viewBox="-20 -7 40 35" aria-hidden="true">
              <g transform="rotate(-9 0 10)"><CameraCard /></g>
            </svg>
            Your Flow prompt
          </label>
          <button className="flow-link" type="button" onClick={() => copy(false)} disabled={!valid}>
            {message && message !== "manual" ? "Copy again" : "Copy only"}
          </button>
        </div>
        <textarea ref={area} id={field} rows={10} value={text} dir="auto" autoComplete="off" readOnly={!!clip}
          maxLength={PROMPT_LIMIT} spellCheck={false} onChange={(event) => {
            copying.current?.abort();
            copying.current = null;
            setMessage(undefined);
            setConfirm(false);
            change(event.target.value);
          }} />
        <div className="flow-caption">
          <span>{writer ? "Written with " + fullName(writer) : "Built-in guide"}</span>
          <span>{text.length > PROMPT_LIMIT - 150 ? (PROMPT_LIMIT - text.length) + " left" : clip ? "Rendered prompt" : "Tap to edit"}</span>
        </div>
      </div>
      <div className="flow-go">
        <p role="status">{message ? messages[message] : "To make the video, paste this into a Flow project and tap Generate."}</p>
        {message === "manual" || message === "blocked" || message === "copied" ? (
          <a className="flow-primary" href={FLOW_URL} target="_blank" rel="noopener noreferrer">Open Flow</a>
        ) : (
          <button className="flow-primary" type="button" onClick={() => copy(true)} disabled={!valid}>
            Copy &amp; open Flow
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 13 13 3M4 3h9v9" />
            </svg>
          </button>
        )}
      </div>
      {__R2_FLOW__.render && !clip && (confirm ? (
        <div className="flow-confirm" role="group" aria-label="Confirm video generation" aria-describedby={field + "-cost"}>
          <p id={field + "-cost"}>Send this prompt to Google’s <a target="_blank" rel="noopener noreferrer"
            href="https://aistudio.google.com/docs/pricing#gemini-omni-1.2-flash">paid Gemini API</a> for one 6s, 720p clip with sound. It won’t appear in Flow. Stopping may still incur a charge.</p>
          <div className="flow-format">
            <button ref={cancel} type="button" onClick={() => setConfirm(false)}>Cancel</button>
            <button type="button" onClick={render} disabled={!valid}>Pay &amp; render</button>
          </div>
        </div>
      ) : (
        <button type="button" className="flow-link" onClick={() => setConfirm(true)} disabled={!valid}>
          Render here with Gemini…
        </button>
      ))}
    </div>
  );
}
