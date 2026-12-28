import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { PROFILES, type BotId } from "../bots.ts";
import { useSpeech } from "./useSpeech.ts";

export function Composer({
  active,
  about,
  onClearAbout,
  onSend,
}: {
  active: boolean;
  about: BotId | null;
  onClearAbout: () => void;
  onSend: (text: string, channel: "text" | "voice") => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const spoken = useRef(false);
  const beforeSpeech = useRef("");
  const speech = useSpeech((heard) => {
    spoken.current = true;
    setText([beforeSpeech.current, heard].filter(Boolean).join(" "));
  });

  useLayoutEffect(() => {
    const element = field.current!;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [text, active]);

  useEffect(() => {
    if (!active) speech.stop();
  }, [active, speech.stop]);

  useEffect(() => {
    if (active && about) field.current?.focus();
  }, [active, about]);

  // Hand the words back for a last look before they are sent.
  const wasListening = useRef(false);
  useEffect(() => {
    if (wasListening.current && !speech.listening) field.current?.focus();
    wasListening.current = speech.listening;
  }, [speech.listening]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!text.trim()) return;
    speech.stop();
    onSend(text, spoken.current ? "voice" : "text");
    spoken.current = false;
    setText("");
    field.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };

  const placeholder = speech.listening ? "Listening…" : about ? `Ask about ${PROFILES[about].name}` : "Message R2-T3";

  return (
    <form className="composer" onSubmit={submit}>
      {about ? (
        <button type="button" className="about" data-bot={about} onClick={onClearAbout} aria-label={`Stop talking about ${PROFILES[about].name}`}>
          <span>
            <BotFigure bot={about} />
            About {PROFILES[about].name}
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m6 6 8 8M14 6l-8 8" />
            </svg>
          </span>
        </button>
      ) : null}
      <div className="field" data-listening={speech.listening}>
        <textarea
          ref={field}
          rows={1}
          value={text}
          onChange={(event) => {
            spoken.current = false;
            setText(event.target.value);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={about ? `Message R2-T3 about ${PROFILES[about].name}` : "Message R2-T3"}
          enterKeyHint="send"
        />
        <button
          type="button"
          className="icon-button mic"
          aria-pressed={speech.listening}
          aria-label="Speak to Liora"
          title={speech.listening ? "Stop listening" : "Speak to Liora"}
          onClick={() => {
            beforeSpeech.current = text.trim();
            speech.toggle();
          }}
        >
          {speech.listening ? (
            <span className="levels" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
          ) : (
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <rect x="7.2" y="2.5" width="5.6" height="9.5" rx="2.8" />
              <path d="M4.5 9.500a5.5 5.5 0 0 0 11 0M10 15v2.5" />
            </svg>
          )}
        </button>
        <button type="submit" className="icon-button send" aria-label="Send" disabled={!text.trim()}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 16V4.500M5 9l5-5 5 5" />
          </svg>
        </button>
      </div>
      <p className="voice-note" role="status">
        {speech.problem ?? (speech.listening ? "Liora is listening. Tap again when you’re done." : "")}
      </p>
    </form>
  );
}
