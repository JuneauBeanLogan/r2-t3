import { useEffect, useLayoutEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { PROFILES, type BotId } from "../bots.ts";
import type { Draft } from "./useDraft.ts";

export function Composer({
  canSend,
  active,
  draft,
  about,
  onClearAbout,
  onSend,
}: {
  canSend: boolean;
  active: boolean;
  draft: Draft;
  about: BotId | null;
  onClearAbout: () => void;
  onSend: () => void;
}) {
  const { text, field, speech } = draft;

  useLayoutEffect(() => {
    const element = field.current!;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [field, text, active]);

  useEffect(() => {
    if (active && about) field.current?.focus();
  }, [field, active, about]);

  // Hand the words back for a last look before they are sent.
  const wasListening = useRef(false);
  useEffect(() => {
    if (wasListening.current && !speech.listening) field.current?.focus();
    wasListening.current = speech.listening;
  }, [field, speech.listening]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend || !text.trim()) return;
    onSend();
    if (window.matchMedia("(hover: hover)").matches) field.current?.focus();
    else field.current?.blur();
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
          onChange={(event) => draft.type(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={about ? `Message R2-T3 about ${PROFILES[about].name}` : "Message R2-T3"}
          enterKeyHint="send"
        />
        <button
          type="button"
          className="icon-button mic"
          aria-pressed={speech.listening}
          aria-label="Speak to R2-T3"
          title={speech.listening ? "Stop listening" : "Speak to R2-T3"}
          onClick={draft.toggleMic}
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
        <button type="submit" className="icon-button send" aria-label="Send" disabled={!canSend || !text.trim()}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 16V4.500M5 9l5-5 5 5" />
          </svg>
        </button>
      </div>
      <p className="voice-note" role="status">
        {speech.problem ?? (speech.listening ? "R2-T3 is listening. Tap again when you’re done." : "")}
      </p>
    </form>
  );
}
