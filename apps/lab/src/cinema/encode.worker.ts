import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from "mediabunny";
import { camera } from "./draw.ts";
import { FPS, FRAMES } from "./shot.ts";
import type { Story } from "./story.ts";

async function encode(story: Story) {
  const canvas = new OffscreenCanvas(story.w, story.h);
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error("Missing canvas");
  const print = new OffscreenCanvas(story.w / 8, story.h / 8);
  const contact = print.getContext("2d", { alpha: false, willReadFrequently: true });
  const draw = camera(ctx, story);
  const target = new BufferTarget();
  const movie = new Output({ target, format: new Mp4OutputFormat({ fastStart: "in-memory" }) });
  const track = new CanvasSource(canvas, { codec: "avc", bitrate: 4_800_000, keyFrameInterval: 1 });
  movie.addVideoTrack(track, { frameRate: FPS });
  await movie.start();
  for (let frame = 0; frame < FRAMES; frame++) {
    draw(frame);
    await track.add(frame / FPS, 1 / FPS);
    if (contact && frame % (FRAMES / 4) === 0) {
      contact.drawImage(canvas, 0, 0, print.width, print.height);
      const still = contact.getImageData(0, 0, print.width, print.height);
      postMessage({ frames: frame + 1, still });
    } else if (frame % 8 === 7) postMessage({ frames: frame + 1 });
  }
  track.close();
  await movie.finalize();
  if (!target.buffer?.byteLength) throw new Error("Empty film");
  return target.buffer;
}

// A dedicated worker per take. Closing it releases canvases and codecs on
// completion, on error and when the user stops in the middle of a render.
self.onmessage = (message: MessageEvent<Story>) => {
  // Keep ownership of the final Blob on the page. WebKit can invalidate
  // worker-originated Blob URLs as soon as their worker is terminated.
  void encode(message.data).then(buffer => postMessage(buffer, { transfer: [buffer] }), () => postMessage(null));
};
