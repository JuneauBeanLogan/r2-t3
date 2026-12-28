import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Film } from "./film.ts";
import type { Story } from "./story.ts";
import { FPS, FRAMES, SECONDS } from "./shot.ts";

type State = "opening" | "paused" | "playing" | "ended";

// A decoder can stop a fraction of a millisecond short of its advertised
// duration without dispatching "ended". Keep Replay available in that case.
function atEnd(video: HTMLVideoElement) {
  return video.ended || (video.duration > 0 && video.duration - video.currentTime < .001);
}

interface ReelProps {
  story: Story;
  time: number;
  ready?: () => void;
  fail: () => void;
  illuminate: (source: HTMLCanvasElement) => void;
}

// Same negative and camera as the MP4 worker. Older iPhones can play the
// illustration in real time even when their browsers have no video encoder.
function LiveReel({ story, time, ready, fail, illuminate }: ReelProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [paint, setPaint] = useState<(frame: number) => void>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let open = true;
    void import("./draw.ts").then(({ camera }) => {
      if (!open) return;
      const ctx = canvas.current!.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Missing canvas");
      setPaint(() => camera(ctx, story));
    }).catch(() => { if (open) setError(true); });
    return () => { open = false; };
  }, [story]);
  const frame = Math.min(FRAMES - 1, Math.floor(time * FPS));
  useLayoutEffect(() => {
    try {
      if (paint) {
        paint(frame);
        illuminate(canvas.current!);
        ready?.();
      }
    } catch { setError(true); }
  }, [frame, paint]);
  useEffect(() => { if (error) fail(); }, [error, fail]);
  return <canvas ref={canvas} width={story.w} height={story.h} />;
}

export function useFilmUrl(film?: Film, generation = 0) {
  const [src, setSrc] = useState<string>();
  useLayoutEffect(() => {
    if (!film?.clip) return;
    const url = URL.createObjectURL(film.clip);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [film, generation]);
  return film?.clip ? src : undefined;
}

interface SurfaceProps {
  action: string;
  toggle: () => void;
  time: number;
  duration: number;
  seek: (time: number) => void;
}

// The film itself is the transport. Tap to toggle playback or drag across
// the picture to inspect a frame. Leave the frame unobstructed on pause.
function Surface({ action, toggle, time, duration, seek }: SurfaceProps) {
  const start = useRef<{ id: number; x: number; time: number; scale: number } | null>(null);
  const moved = useRef(false);
  const position = (time: number) => seek(Math.max(0, Math.min(duration - 1 / FPS, time)));
  return (
    <button type="button" className="picture-toggle" aria-label={action + " film"}
      aria-description="Slide across the picture or use the arrow keys to find a frame."
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        moved.current = false;
        start.current = { id: e.pointerId, x: e.clientX, time, scale: duration / e.currentTarget.clientWidth };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const press = start.current;
        if (!press || press.id !== e.pointerId) return;
        const delta = e.clientX - press.x;
        if (Math.abs(delta) < 7 && !moved.current) return;
        moved.current = true;
        position(press.time + delta * press.scale);
      }}
      onLostPointerCapture={() => { start.current = null; }}
      onClick={e => { if (!moved.current || !e.detail) toggle(); }}
      onKeyDown={e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        position(time + (e.key === "ArrowRight" ? 1 : -1) / FPS);
      }}>
      {action === "Play" && time === 0 && (
        <svg width="58" height="58" viewBox="0 0 56 56" aria-hidden="true">
          <circle cx="28" cy="28" r="26" fill="#061621bf" stroke="currentColor" />
          <path d="M22 17v22l17-11z" fill="currentColor" />
        </svg>
      )}
    </button>
  );
}

interface Props {
  film: Film;
  src?: string;
  reduced: boolean;
  edit: () => void;
}

export function Player({ film, src, reduced, edit }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const queuedFrame = useRef<number | null>(null);
  const light = useRef<HTMLCanvasElement>(null);
  const requested = useRef(false);
  const lastLight = useRef(-Infinity);
  const [state, setState] = useState<State>("opening");
  const [muted, mute] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(SECONDS);
  const [failed, fail] = useState(false);
  const [attempt, reload] = useState(0);
  const alternate = useFilmUrl(attempt ? film : undefined, attempt);
  const media = alternate ?? src;
  const [live, playLive] = useState(!film.clip);
  const [drawn, markDrawn] = useState(false);
  const playing = state === "playing";
  const ended = state === "ended";
  const action = playing ? "Pause" : ended ? "Replay" : "Play";

  // Borrow the actual colors at the edges of the film for the light on
  // the desks. Downsample in the compositor, never read the pixels back.
  function illuminate(source: HTMLVideoElement | HTMLCanvasElement) {
    const now = performance.now();
    if (reduced || !light.current || now - lastLight.current < 240) return;
    if (source instanceof HTMLVideoElement && source.readyState < 2) return;
    lastLight.current = now;
    try {
      const ctx = light.current.getContext("2d");
      if (!ctx) return;
      // Feather the edges at 12×12, before the compositor scales the glow.
      const falloff = ctx.createRadialGradient(6, 6, 3, 6, 6, 6);
      falloff.addColorStop(0, "black");
      falloff.addColorStop(1, "transparent");
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(source, 0, 0, 12, 12);
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = falloff;
      ctx.fillRect(0, 0, 12, 12);
    } catch {
      // An unavailable video texture should never interrupt playback.
      lastLight.current = Infinity;
    }
  }

  function seek(target: number) {
    // Keep the thumb responsive, but give the decoder just one seek at
    // a time. WebKit can otherwise land on an earlier frame after release.
    const element = video.current;
    if (element?.seeking) queuedFrame.current = target;
    else if (element) {
      queuedFrame.current = null;
      element.currentTime = target;
    }
    setTime(target);
    if (ended) setState("paused");
  }

  function pause() {
    requested.current = false;
    video.current?.pause();
    setState("paused");
  }

  function play() {
    if (document.hidden) return pause();
    requested.current = true;
    if (ended) {
      // WebKit can get stuck seeking an ended MP4 back to zero. Reset
      // the decoder on this same in-memory URL, within the tap gesture.
      queuedFrame.current = null;
      video.current?.load();
      setTime(0);
    }
    if (video.current) {
      // iOS can require a fresh gesture even with inline muted playback.
      const element = video.current;
      element.play().catch(() => {
        if (video.current === element && !element.error) setState("paused");
      });
    } else if (live) setState("playing");
  }

  useEffect(() => {
    if (state !== "opening" || (!media && !live) || failed) return;
    if (reduced && !requested.current) return setState("paused");
    // Let the screen finish unrolling before exposing the first frame.
    const timer = window.setTimeout(play, 575);
    return () => window.clearTimeout(timer);
  }, [state, reduced, media, live, failed]);

  useEffect(() => {
    if (!playing) return;
    const hide = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [playing]);

  useEffect(() => {
    // Don't spend the six seconds downloading the drawing module on a
    // slow connection. Start the live clock only after the first paint.
    if (!live || !drawn || !playing || failed) return;
    const start = performance.now() - 1000 * time;
    let previous = Math.floor(time * FPS);
    let request = requestAnimationFrame(step);
    function step(now: number) {
      const seconds = Math.max(0, (now - start) / 1000);
      const frame = Math.min(FRAMES, Math.floor(seconds * FPS));
      if (frame !== previous) setTime(frame / FPS);
      previous = frame;
      if (seconds >= SECONDS) setState("ended");
      else request = requestAnimationFrame(step);
    }
    return () => cancelAnimationFrame(request);
  }, [live, drawn, playing, failed]);

  function decodeFailed() {
    queuedFrame.current = null;
    // Some WebKit builds intermittently fail the first range read from
    // a Blob. Retry only the local decoder, never the provider request.
    if (attempt < 2 && !time && !video.current?.readyState) {
      reload(attempt + 1);
      setState("opening");
      return;
    }
    if (film.kind === "gemini") return fail(true);
    playLive(true);
    setTime(0);
    setState("opening");
  }

  return (
    <>
      {!failed && !reduced && <canvas ref={light} className="spill" aria-hidden="true" width={12} height={12} />}
      <div className="drop-screen" data-playback={state} data-live={live || undefined}>
        <div className="picture">
          {failed ? <p role="alert">{film.clip
            ? "This browser couldn’t play the video. Save the MP4 to open it in your player."
            : "This browser couldn’t draw the film. Your idea is still at the projector."}</p>
            : live && film.kind === "studio" ? <LiveReel story={film.story} time={time} illuminate={illuminate}
                ready={drawn ? undefined : () => markDrawn(true)} fail={() => fail(true)} />
            : media && <video key={media} ref={video} playsInline muted={muted} src={media} preload="auto"
              aria-label={film.kind === "gemini" ? "Gemini video" : "Illustrated film"}
              onPlaying={() => setState("playing")}
              onPause={e => setState(atEnd(e.currentTarget) ? "ended" : "paused")}
              onSeeked={() => {
                if (queuedFrame.current !== null) seek(queuedFrame.current);
              }}
              onTimeUpdate={e => {
                if (queuedFrame.current !== null) return;
                illuminate(e.currentTarget);
                setTime(e.currentTarget.currentTime);
                if (atEnd(e.currentTarget)) setState("ended");
              }}
              onEnded={() => setState("ended")}
              onDurationChange={e => {
                const length = e.currentTarget.duration;
                if (Number.isFinite(length) && length > 0) setDuration(length);
              }}
              onError={decodeFailed} />}
          {!failed && <Surface action={action} toggle={playing ? pause : play} time={time} duration={duration}
            seek={at => { pause(); seek(at); }} />}
        </div>
        {!failed && <div className="cinema-timeline" aria-hidden="true">
          <i style={{ transform: "scaleX(" + Math.min(1, time / duration) + ")" }} />
        </div>}
      </div>
      <div className="projection-controls">
        <button type="button" onClick={edit}>Edit idea</button>
        {!failed && <button type="button" onClick={playing ? pause : play}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20">
            {playing ? <path d="M4 2h4v16H4Zm8 0h4v16h-4Z" fill="currentColor" />
              : ended ? <path d="M4 6a7 7 0 1 1-1 5M4 1v6h6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              : <path d="M4 2v16l14-8Z" fill="currentColor" />}
          </svg> {action}
        </button>}
        {!failed && film.kind === "gemini" ? (
          <button type="button" onClick={() => mute(!muted)}>{muted ? "Sound on" : "Mute"}</button>
        ) : <span className="film-format">{live ? "Live · 6s" : "720p · 6s"}</span>}
      </div>
    </>
  );
}
