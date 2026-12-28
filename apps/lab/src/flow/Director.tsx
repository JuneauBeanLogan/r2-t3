import { useId, useLayoutEffect, useRef } from "react";
import { Equipment } from "../office/Equipment.tsx";
import { isBrief, WRITERS } from "./brief.ts";
import type { DirectorState } from "./useDirector.ts";
import { AtWork } from "./Frames.tsx";
import { Idea } from "./Idea.tsx";
import { localDraft } from "./local.ts";
import { Review } from "./Review.tsx";
import "./director.css";

interface Props {
  director: DirectorState;
  close: () => void;
  settings: () => void;
  play?: () => void;
  queued: boolean;
}

export function FlowDirector({ director, close, settings, play, queued }: Props) {
  const title = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { draft, pending, note, error, update, run, stop } = director;
  const { result, brief, reviewing } = draft;

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    modal.current!.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [pending, reviewing]);

  return (
    <dialog ref={modal} className="flow" aria-labelledby={title} onCancel={close}
      onClick={(event) => { if (event.target === modal.current && !pending) close(); }}>
      <article>
        <header>
          <Equipment machine="projector" />
          <h2 id={title} ref={heading} tabIndex={-1} aria-describedby={reviewing && !pending ? title + "-ready" : undefined}>
            Google Flow
          </h2>
          {reviewing && !pending && <span className="visually-hidden" id={title + "-ready"}>
            {result?.clip ? "Your clip is ready." : "Your prompt is ready."}
          </span>}
          {!pending && <button type="button" className="flow-link" onClick={settings}>My stack</button>}
          {pending && pending !== "render" ? (
            <button type="button" className="flow-link flow-minimize" aria-label="Minimize Flow" onClick={close}>
              Minimize
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </button>
          ) : (
            <button type="button" className="icon-button" aria-label="Close Flow" onClick={close}>×</button>
          )}
        </header>
        {error && <p className="flow-error" role="alert">{error}</p>}
        {reviewing && result?.renderUnconfirmed && !pending && !error &&
          <p className="flow-error" role="alert">Your last render wasn’t confirmed. Check Google billing before trying again.</p>}
        {pending ? (
          <div className="flow-wait">
            <AtWork task={pending} look={brief.style} ready={!!note} />
            <p role="status">{pending === "render" ? "Gemini is filming your scene…" : WRITERS[pending] +
              (note ? " is finishing your shot…" : " is writing your shot…")}</p>
            {pending !== "render" && <div className="flow-note" key={note ? "camera" : "idea"}>
              <small>{note ? "Camera" : "Your idea"}</small>
              <p dir="auto">{note || brief.idea}</p>
            </div>}
            <small>{pending === "render" ? "Stopping here may still incur a charge."
              : "The projector keeps working when minimized."}</small>
            <button type="button" className="flow-link" onClick={stop}>Stop waiting</button>
          </div>
        ) : reviewing && result ? (
          <Review result={result} change={(text) => update({ ...draft, result: { ...result, text } })}
            back={() => update({ ...draft, reviewing: false })}
            render={() => run("render")} />
        ) : (
          <Idea brief={brief} update={(next) => update({ ...draft, brief: next })} queued={queued} play={play}
            writer={draft.writer} select={(writer) => update({ ...draft, writer })}
            restore={result ? () => update({ ...draft, reviewing: true }) : undefined}
            shape={(writer) => {
              if (!isBrief(brief)) return;
              if (writer) void run(writer);
              else update({ ...draft, reviewing: true, result: { text: localDraft(brief), source: brief, writer } });
            }} />
        )}
      </article>
    </dialog>
  );
}
