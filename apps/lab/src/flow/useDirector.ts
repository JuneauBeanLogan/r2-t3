import { useLayoutEffect, useRef, useState } from "react";
import type { Writer } from "./brief.ts";
import { direct, render, describeError } from "./client.ts";
import { blank, type Draft } from "./draft.ts";

export type Ticket = "writing" | "framing" | "ready" | "attention";

// One in-memory draft per studio. A writer can outlive its dialog, even
// if the shelf is rearranged. A paid render stays tied to the open panel.
export function useDirector(visible: boolean) {
  const [draft, setDraft] = useState(blank);
  const [pending, setPending] = useState<Writer | "render" | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(false);
  const request = useRef<AbortController | null>(null);
  const { result, brief } = draft;

  function cancel() {
    request.current?.abort();
    request.current = null;
    setPending(null);
  }

  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (visible && !pending) setUnread(false);
    if (!visible && pending === "render") cancel();
    if (!visible && !unread) setError("");
  }, [visible, pending, unread]);

  function update(next: Draft) {
    setError("");
    setNote("");
    setDraft(next);
  }

  async function run(operation: Writer | "render") {
    if (request.current || !visible) return;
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
    setUnread(operation !== "render");
    try {
      if (operation === "render") {
        if (!result) return;
        // Closing the panel aborts the transfer, but cannot undo billing.
        setDraft({ ...draft, result: { ...result, renderUnconfirmed: true } });
        const clip = await render(result.text.trim(), result.source.aspect, controller.signal);
        if (!controller.signal.aborted) update({ ...draft, result: { ...result, clip, renderUnconfirmed: false } });
      } else {
        let camera: string | undefined;
        const text = await direct(brief, operation, controller.signal, (direction) => {
          if (request.current !== controller) return;
          camera = direction;
          setNote(direction);
        });
        if (!controller.signal.aborted) update({ ...draft, reviewing: true, result: { text, source: brief, writer: operation, camera } });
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
    cancel();
    setError(pending === "render" ? "Stopped waiting. Google may still finish and charge for this clip." : "Stopped. Your idea is still here.");
  }

  const ticket: Ticket | null = visible || !unread ? null
    : pending ? (note ? "framing" : "writing")
    : error ? "attention" : "ready";
  return { draft, pending, note, error, ticket, update, run, stop };
}

export type DirectorState = ReturnType<typeof useDirector>;
