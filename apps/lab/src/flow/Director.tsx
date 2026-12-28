import { useId, useLayoutEffect, useRef, useState } from "react";
import { Equipment } from "../office/Equipment.tsx";
import { isBrief, WRITERS, type Writer } from "./brief.ts";
import { direct, render, describeError } from "./client.ts";
import type { Draft } from "./draft.ts";
import { AtWork } from "./Frames.tsx";
import { Idea } from "./Idea.tsx";
import { localDraft } from "./local.ts";
import { Review } from "./Review.tsx";
import "./director.css";

interface Props {
  draft: Draft;
  setDraft: (value: Draft) => void;
  close: () => void;
  settings: () => void;
  play?: () => void;
  queued: boolean;
}

export function FlowDirector({ draft, setDraft, close, settings, play, queued }: Props) {
  const title = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState<Writer | "render" | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const { result, brief, reviewing } = draft;

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => {
      request.current?.abort();
      dialog.close();
    };
  }, []);

  useLayoutEffect(() => {
    modal.current!.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [pending, reviewing]);

  function update(next: Draft) {
    setError("");
    setDraft(next);
  }

  async function run(operation: Writer | "render") {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    // The phone can lose the connection mid-shot. The server's own timeout
    // may never make it through a stalled gateway.
    const deadline = window.setTimeout(() => {
      if (request.current !== controller || controller.signal.aborted) return;
      controller.abort();
      request.current = null;
      setPending(null);
      setError(operation === "render"
        ? "No clip came back in time. Check Google billing before retrying."
        : "The director took too long. Your idea is still here.");
    }, operation === "render" ? 195_000 : operation === "qwen" ? 90_000 : 45_000);
    setError("");
    setNote("");
    setPending(operation);
    try {
      if (operation === "render") {
        if (!result) return;
        // Closing the panel aborts the transfer, but cannot undo billing.
        setDraft({ ...draft, result: { ...result, renderUnconfirmed: true } });
        const clip = await render(result.text.trim(), result.source.aspect, controller.signal);
        if (!controller.signal.aborted) update({ ...draft, result: { ...result, clip, renderUnconfirmed: false } });
      } else {
        const text = await direct(brief, operation, controller.signal, setNote);
        if (!controller.signal.aborted) update({ ...draft, reviewing: true, result: { text, source: brief, writer: operation } });
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(describeError(error) + (operation === "render" ? " Check Google billing before retrying." : ""));
    } finally {
      window.clearTimeout(deadline);
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(null);
      }
    }
  }

  function stop() {
    request.current?.abort();
    request.current = null;
    setPending(null);
    setError(pending === "render" ? "Stopped waiting. Google may still finish and charge for this clip." : "Stopped. Your idea is still here.");
  }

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
          <button type="button" className="icon-button" aria-label="Close Flow" onClick={close}>×</button>
        </header>
        {error && <p className="flow-error" role="alert">{error}</p>}
        {reviewing && result?.renderUnconfirmed && !pending && !error &&
          <p className="flow-error" role="alert">Your last render wasn’t confirmed. Check Google billing before trying again.</p>}
        {pending ? (
          <div className="flow-wait">
            <AtWork task={pending} look={brief.style} ready={!!note} />
            <p role="status">{pending === "render" ? "Gemini is filming your scene…" : WRITERS[pending] +
              (note ? " is writing the last frame…" : " is writing your shot…")}</p>
            {pending !== "render" && <div className="flow-note" key={note ? "camera" : "idea"}>
              <small>{note ? "Camera" : "Your idea"}</small>
              <p dir="auto">{note || brief.idea}</p>
            </div>}
            {pending === "render" && <small>Stopping here may still incur a charge.</small>}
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
