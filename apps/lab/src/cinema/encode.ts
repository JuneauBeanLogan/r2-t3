import type { Print } from "./film.ts";
import type { Story } from "./story.ts";

/** Encoding is optional. On a browser without H.264 WebCodecs we can
 * still screen exactly the same frames live at the projector. */
export async function encode(story: Story, signal: AbortSignal, progress: (print: Print) => void) {
  signal.throwIfAborted();
  if (!window.VideoEncoder || !window.OffscreenCanvas || !window.Worker) return;
  let worker: Worker;
  try {
    worker = new Worker(new URL("./encode.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return;
  }
  return new Promise<Blob | undefined>((resolve) => {
    const stop = () => finish();
    let stall = window.setTimeout(stop, 15_000);
    function finish(movie?: Blob) {
      window.clearTimeout(stall);
      signal.removeEventListener("abort", stop);
      worker.terminate();
      resolve(movie);
    }
    worker.onmessage = ({ data }: MessageEvent<ArrayBuffer | Print | null>) => {
      if (!data || data instanceof ArrayBuffer) return finish(data?.byteLength ? new Blob([data], { type: "video/mp4" }) : undefined);
      window.clearTimeout(stall);
      stall = window.setTimeout(stop, 15_000);
      progress(data);
    };
    worker.onerror = stop;
    worker.onmessageerror = stop;
    signal.addEventListener("abort", stop, { once: true });
    try { worker.postMessage(story); } catch { stop(); }
  });
}

// One local print may run alongside the end of a workspace draft. Reuse
// it only if the approved drawing instructions match in their entirety.
// No writer or provider call is made from this function.
export function startPrint(story: Story, progress: (print: Print) => void) {
  const controller = new AbortController();
  const key = JSON.stringify(story);
  const clip = encode(story, controller.signal, update => {
    if (!controller.signal.aborted) progress(update);
  }).catch(() => undefined);
  return {
    clip,
    matches: (final: Story) => key === JSON.stringify(final),
    stop: () => controller.abort(),
  };
}
