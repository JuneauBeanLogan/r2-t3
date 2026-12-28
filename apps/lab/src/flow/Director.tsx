import { useId, useLayoutEffect, useRef, useState } from "react";
import { isBrief, WRITERS, type Style } from "./brief.ts";
import type { Studio } from "../cinema/film.ts";
import { useFilmUrl } from "../cinema/Player.tsx";
import type { DirectorState } from "./useDirector.ts";
import { AtWork } from "./Frames.tsx";
import { Idea } from "./Idea.tsx";
import { finishWithCamera, guide } from "./local.ts";
import { cameraStart } from "./placement.ts";
import { Reframe } from "./Reframe.tsx";
import { Review } from "./Review.tsx";
import { Shutter } from "./Shutter.tsx";
import { Viewfinder } from "./Viewfinder.tsx";
import "./director.css";
import "./landscape.css";

interface Props {
  director: DirectorState;
  project: (kind: Studio) => void;
  replay: () => void;
  close: () => void;
  settings: () => void;
  play?: () => void;
  queued: boolean;
}

// Open at the projector's actual position, including on a rearranged shelf.
// Closing hands control back immediately, even if a writer finishes during the gesture.
function enter(dialog: HTMLDialogElement) {
  const shelf = dialog.closest(".office")?.querySelector<HTMLButtonElement>(".tool-shelf [data-flow]");
  dialog.showModal();
  const motion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const from = shelf?.getBoundingClientRect();
  if (motion && from?.width && dialog.animate) {
    const { left, top, width, height } = dialog.getBoundingClientRect();
    const center = " at " + (from.left + from.width / 2 - left) + "px " + (from.top + from.height / 2 - top) + "px)";
    dialog.animate([
      { clipPath: "circle(13px" + center, opacity: .38 },
      { clipPath: "circle(" + Math.ceil(Math.hypot(width, height)) + "px" + center, opacity: 1 },
    ], { duration: 415, easing: "cubic-bezier(.22,.72,.2,1)" });
  }
  return () => {
    dialog.close();
    if (shelf?.isConnected) {
      shelf.focus({ preventScroll: true });
      if (motion) shelf.querySelector(".equipment")?.animate?.([
        { transform: "scale(1.28)", filter: "brightness(1.6)" }, { transform: "none", filter: "none" },
      ], { duration: 380, easing: "ease-out" });
    }
  };
}

export function FlowDirector({ director, project, replay, close, settings, play, queued }: Props) {
  const title = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { draft, note, error, update, run, stop, last } = director;
  const pending = director.pending === "draw" ? null : director.pending;
  const { result, brief, reviewing } = draft;
  const previous = useFilmUrl(last?.kind === "gemini" ? last : undefined);
  const [look, preview] = useState<Style>();
  const [framing, reveal] = useState(false);
  const current = reviewing && result ? result.source : brief;
  const hasCamera = reviewing && result && cameraStart(result.text, result.camera) >= 0;
  const showing = !!hasCamera && framing && !pending;
  const writing = pending && pending !== "render";
  const recovery = !pending && !reviewing && draft.writer === "qwen" && note ? finishWithCamera(brief, note) : undefined;

  useLayoutEffect(() => enter(modal.current!), []);

  useLayoutEffect(() => {
    modal.current!.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
    preview(undefined);
    reveal(false);
  }, [pending, reviewing]);

  return (
    <dialog ref={modal} className="flow" aria-labelledby={title} onCancel={close}>
      <article>
        <header>
          {writing ? <span>{WRITERS[pending]}</span> : (
            <button type="button" className="flow-link" aria-label="Close Flow" onClick={close}>
              <svg viewBox="0 0 12 18" width="12" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M9 2 2 9l7 7" />
              </svg>
              Office
            </button>
          )}
          <h2 id={title} ref={heading} tabIndex={-1} aria-describedby={reviewing && !pending ? title + "-ready" : undefined}>
            Office projector
          </h2>
          {reviewing && !pending && <span className="visually-hidden" id={title + "-ready"}>
            {result?.clip ? "Your clip is ready." : "Your prompt is ready."}
          </span>}
          {pending ? <span>{current.aspect}</span> : <button type="button" className="flow-link" onClick={settings}>My stack</button>}
        </header>
        <div className="flow-stage" data-framing={showing}>
          <AtWork task={pending ?? (reviewing ? result?.writer ?? null : draft.writer)}
            brief={look ? { ...current, style: look } : current} working={!!pending} ready={pending ? !!note : reviewing} />
          {showing && result && <Reframe result={result} change={(next) => update({ ...draft, result: next })} />}
          {!pending && !reviewing && last ? (
            <button type="button" className="stage-command" onClick={replay}><span>Last film</span></button>
          ) : !pending && !reviewing && !brief.idea && play && (
            <button type="button" className="stage-command" aria-label={(queued ? "Queue" : "Watch") + " the office short · Moonlight Sail · Local demo"} onClick={play}>
              <span>{queued ? "Queue demo" : "Sample film"}</span>
            </button>
          )}
          {!pending && hasCamera && (
            <button type="button" className="stage-command" aria-pressed={showing} onClick={() => reveal(!showing)}>
              <span>{showing ? "Back to desk" : "See framing"}</span>
            </button>
          )}
        </div>
        <div className="projection">
          {previous && !pending && !(reviewing && result?.clip) && (
            <p className="keep-film">
              <a href={previous} download="R2-T3.mp4">Save last Gemini film ↓</a>
              A new film or reload replaces it.
            </p>
          )}
          {error && <p className="flow-error" role="alert">{error}</p>}
          {recovery && (
            <button type="button" className="flow-link use-note"
              onClick={() => update({ ...draft, reviewing: true, result: recovery })}>
              Finish on device with Qwen’s camera note
            </button>
          )}
          {reviewing && result?.renderUnconfirmed && !pending && !error &&
            <p className="flow-error" role="alert">Your last render wasn’t confirmed. Check Google billing before trying again.</p>}
          {pending ? (
            <div className="flow-wait">
              <div key={note ? "camera" : "idea"} className="director-note">
                <div className="viewfinder">
                  <Viewfinder brief={current} note={note} />
                </div>
                <small>{note ? "Camera note" : "Scene sketch"}</small>
                <p dir="auto" aria-live="polite">{note || current.idea}</p>
              </div>
              <Shutter action="working"
                label={pending === "render" ? "Gemini is filming your scene…" : WRITERS[pending] +
                  (note ? " is finishing your shot…" : " is writing your shot…")}
                caption={pending === "render" ? "Stopping here may still incur a charge." : "The projector keeps working when minimized."}
                left={<button type="button" className="flow-link" aria-label="Stop waiting" onClick={stop}>Stop</button>}
                right={writing && <button type="button" className="flow-link" aria-label="Minimize Flow" onClick={close}>Minimize</button>} />
            </div>
          ) : reviewing && result ? (
            <Review key={result.camera} framing={showing} result={result} change={(text) => update({ ...draft, result: { ...result, text, edited: true } })}
              back={() => update({ ...draft, reviewing: false })}
              project={project} replay={last?.take === result ? replay : undefined} />
          ) : (
            <Idea project={project} brief={brief} update={(next) => update({ ...draft, brief: next })} look={look} preview={preview}
              writer={draft.writer} select={(writer) => update({ ...draft, writer })}
              restore={result ? () => update({ ...draft, reviewing: true }) : undefined}
              shape={(writer) => {
                if (!isBrief(brief)) return;
                if (writer) void run({ kind: "prompt", writer });
                else update({ ...draft, reviewing: true, result: guide(brief) });
              }} />
          )}
        </div>
      </article>
    </dialog>
  );
}
