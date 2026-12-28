import { useEffect, useLayoutEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { PROFILES, type BotId } from "../bots.ts";
import type { Draft } from "./useDraft.ts";

function fit(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  element.style.height = `${element.scrollHeight}px`;
  if (element.selectionStart === element.value.length) element.scrollTop = element.scrollHeight;
}

export function Composer({
  canSend,
  toFlow,
  active,
  draft,
  about,
  onClearAbout,
  onSend,
}: {
  canSend: boolean;
  toFlow?: boolean;
  active: boolean;
  draft: Draft;
  about: BotId | null;
  onClearAbout: () => void;
  onSend: () => void;
}) {
  const { text, field, speech } = draft;

  useLayoutEffect(() => {
    fit(field.current!);
  }, [field, text, active]);

  // A rotation or the view switcher stepping aside can rewrap an unchanged draft.
  useLayoutEffect(() => {
    const element = field.current!;
    let width = element.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      // Applying the new height inside the resize callback can cause a layout loop in Safari.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(element));
    });
    observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [field]);

  useEffect(() => {
    // An earlier “Talk about this” can survive a trip to the office.
    // Keep the arrow keys on Views while moving through the tabs.
    if (active && about && !document.activeElement?.closest(".compass")) field.current?.focus();
  }, [field, active, about]);

  // Hand the words back for a last look before they are sent.
  const wasListening = useRef(false);
  useEffect(() => {
    if (active && wasListening.current && !speech.listening) field.current?.focus();
    wasListening.current = speech.listening;
  }, [active, field, speech.listening]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend || !text.trim()) return;
    onSend();
    if (toFlow) return;
    if (window.matchMedia("(hover: hover)").matches) field.current?.focus();
    else field.current?.blur();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };

  const placeholder = speech.listening ? "Listening…" : about ? "Ask a question" : "Message R2-T3";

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
          enterKeyHint={toFlow ? "go" : "send"}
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
        <button type="submit" className="icon-button send" aria-label={toFlow ? "Open Flow draft" : "Send"}
          aria-haspopup={toFlow ? "dialog" : undefined} disabled={!canSend || !text.trim()}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d={toFlow ? "M5 15 15 5H6M15 5V14" : "M10 16V4.500M5 9l5-5 5 5"} />
          </svg>
        </button>
      </div>
      <p className="voice-note" role="status">
        {speech.problem ?? (speech.listening ? "R2-T3 is listening. Tap again when you’re done." : "")}
      </p>
    </form>
  );
}
