import { useLayoutEffect, useRef, useState } from "react";
import { isBrief, PROMPT_LIMIT, quickWriter, WORKSPACE_IDEA_LIMIT, type Writer } from "./brief.ts";
import { direct, render, describeError } from "./client.ts";
import { blank, type Draft, type Treatment } from "./draft.ts";
import { finishWithCamera, guide } from "./local.ts";
import { startPrint } from "../cinema/encode.ts";
import { storyboard } from "../cinema/story.ts";
import type { Film, Print, Screening, Studio } from "../cinema/film.ts";

export type Ticket = "writing" | "framing" | "ready" | "attention" | "filming" | "premiere";

type Order = { kind: "prompt"; writer: Writer } | { kind: Studio; talk?: string } | { kind: "finish" };
type Task = Writer | "render" | "draw";
interface Job { controller: AbortController; task?: Task; print?: ReturnType<typeof startPrint> }

function cancel(job: Job | null) {
  job?.controller.abort();
  job?.print?.stop();
}

// The request belongs to the studio, not a particular dialog or component
// mount. Only an explicit action can start a take, including paid retries.
export function useDirector(visible: boolean) {
  const [draft, setDraft] = useState(blank);
  const [pending, setPending] = useState<Task | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(false);
  const [screen, setScreen] = useState<Screening | null>(null);
  const [minimized, minimize] = useState(false);
  const [last, setLast] = useState<Film>();
  const request = useRef<Job | null>(null);

  useLayoutEffect(() => () => cancel(request.current), []);
  useLayoutEffect(() => {
    if (visible && !pending) setUnread(false);
    if (!visible && !unread && !screen) setError("");
  }, [visible, pending, unread, screen]);

  function update(next: Draft) {
    setError("");
    setNote("");
    setDraft(next);
  }

  function stop() {
    const active = request.current;
    if (!active) return;
    cancel(active);
    request.current = null;
    setPending(null);
    setError(active.task === "render" ? "Stopped waiting. Google may still finish and charge for this clip."
      : active.task === "haiku" || active.task === "sonnet" ? "Stopped. Anthropic may still charge for the draft."
      : "Stopped. Your idea is still here.");
  }

  const canFinish = screen?.kind === "studio" && screen.writer === "qwen" &&
    (pending === "qwen" || (!!error && !pending && !draft.reviewing));

  async function run(order: Order) {
    const finish = order.kind === "finish";
    const kind = finish ? "studio" : order.kind;
    const talk = order.kind === "studio" ? order.talk : undefined;
    // A slow workspace model may yield the job to the local guide. Aborting
    // the writer keeps late tokens out of the cut. No paid job can switch.
    if (finish) {
      if (!canFinish || !screen || (request.current && request.current.task !== "qwen")) return;
    } else if (request.current || screen || (!visible && !talk)) return;
    if (kind === "gemini" && !__R2_FLOW__.render) return;
    // Talk's one-tap shortcut never calls a paid provider.
    const base = talk ? { ...draft, reviewing: false, brief: { ...draft.brief, idea: talk } } : draft;
    let take: Treatment | undefined = finish ? finishWithCamera(base.brief, note) ?? guide(base.brief)
      : base.reviewing ? base.result : undefined;
    const brief = take?.source ?? base.brief;
    const writer = take ? null : talk ? quickWriter(base.writer, talk) : order.kind === "prompt" ? order.writer : base.writer;
    if (!isBrief(brief) || (writer === "qwen" && brief.idea.length > WORKSPACE_IDEA_LIMIT)) return;
    if (take && (!take.text.trim() || take.text.length > PROMPT_LIMIT || (kind === "gemini" && take.clip))) return;

    const controller = new AbortController();
    const job: Job = { controller };
    if (finish && request.current) {
      job.print = request.current.print;
      request.current.print = undefined;
      cancel(request.current);
    }
    request.current = job;
    const { signal } = controller;
    let timer: number | undefined;
    function begin(step: Task) {
      job.task = step;
      setPending(step);
      window.clearTimeout(timer);
      if (step === "draw") return;
      timer = window.setTimeout(() => {
        if (request.current !== job || signal.aborted) return;
        cancel(job);
        request.current = null;
        setPending(null);
        setError(step === "render" ? "No clip came back in time. Check Google billing before retrying."
          : step === "qwen" ? "The director took too long. Your idea is still here."
          : "The director took too long. Anthropic may still charge for the draft.");
      }, step === "render" ? 195_000 : step === "qwen" ? 90_000 : 45_000);
    }
    function progress({ frames, still }: Print) {
      setScreen(current => current && {
        ...current, frames, stills: still ? [...current.stills, still] : current.stills,
      });
    }
    update(base);
    setUnread(kind === "prompt");
    if (kind !== "prompt") {
      if (!job.print) setScreen({ kind, brief, writer: take?.writer ?? writer, frames: 0, stills: [], started: performance.now() });
      minimize(false);
    }
    try {
      if (!take && writer) {
        begin(writer);
        let camera: string | undefined;
        const text = await direct(brief, writer, signal, (direction) => {
          if (request.current !== job) return;
          camera = direction;
          setNote(direction);
          if (kind === "studio" && writer === "qwen" && !job.print) {
            job.print = startPrint(storyboard({ text: camera, writer, source: brief, camera }), progress);
          }
        });
        signal.throwIfAborted();
        take = { text, source: brief, writer, camera };
      }
      take ??= guide(brief);
      const review = { ...base, reviewing: true, result: take };
      setDraft(review);
      if (kind === "prompt") return;

      let film: Film;
      if (kind === "gemini") {
        begin("render");
        const approved = { ...brief, idea: take.text };
        setScreen(current => current && { ...current, brief: approved });
        setDraft({ ...review, result: { ...take, renderUnconfirmed: true } });
        const clip = await render(take.text.trim(), brief.aspect, signal);
        signal.throwIfAborted();
        take = { ...take, clip, renderUnconfirmed: false };
        setDraft({ ...review, result: take });
        film = { kind, clip, take };
      } else {
        begin("draw");
        const story = storyboard(take);
        setScreen(current => current && { ...current, brief: { ...brief, idea: story.title } });
        if (!job.print?.matches(story)) {
          job.print?.stop();
          setScreen(current => current && { ...current, frames: 0, stills: [] });
          job.print = startPrint(story, progress);
        }
        const clip = await job.print.clip;
        signal.throwIfAborted();
        film = { kind, story, clip, take };
      }
      setLast(film);
      setScreen(current => current && { ...current, film, stills: [] });
    } catch (error) {
      if (!signal.aborted) setError(describeError(error) + (job.task === "render" ? " Check Google billing before retrying." : ""));
    } finally {
      window.clearTimeout(timer);
      job.print?.stop();
      if (request.current === job) {
        request.current = null;
        setPending(null);
      }
    }
  }

  function leave() {
    if (pending) minimize(true);
    else setScreen(null);
  }

  function replay() {
    if (!last || screen || request.current) return;
    setScreen({ kind: last.kind, brief: last.take.source, writer: last.take.writer, frames: 0, stills: [], film: last, replay: true });
    minimize(false);
  }

  const ticket: Ticket | null = screen ? (!minimized ? null : pending ? "filming" : error ? "attention" : "premiere")
    : visible || !unread ? null : pending ? (note ? "framing" : "writing") : error ? "attention" : "ready";
  return {
    draft, pending, note, error, ticket, update, run, stop, last, replay, leave,
    screen, watching: !!screen && !minimized, rejoin: () => minimize(false),
    finishHere: canFinish ? () => void run({ kind: "finish" }) : undefined,
  };
}

export type DirectorState = ReturnType<typeof useDirector>;
