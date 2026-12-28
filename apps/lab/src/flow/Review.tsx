import { useId, useLayoutEffect, useRef, useState } from "react";
import { fullName, PROMPT_LIMIT, STYLES } from "./brief.ts";
import { transfer, type Handoff } from "./client.ts";
import type { Treatment } from "./draft.ts";
import { cameraStart } from "./placement.ts";
import { Shutter } from "./Shutter.tsx";
import { FilmShutter } from "./FilmShutter.tsx";
import type { Studio } from "../cinema/film.ts";

const messages: Record<Handoff, string> = {
  manual: "Copy the selected text, then open Flow.",
  copied: "Copied. Paste into a video project in Flow and tap Generate.",
  blocked: "Copied. Tap Open Flow to continue.",
  opened: "Copied. Paste it into your Flow project and tap Generate.",
};

interface Props {
  result: Treatment;
  framing: boolean;
  change: (text: string) => void;
  back: () => void;
  project: (kind: Studio) => void;
  replay?: () => void;
}

export function Review({ result, framing, back, change, project, replay }: Props) {
  const { text, source, writer, clip, camera, recovered } = result;
  const field = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const ink = useRef<HTMLDivElement>(null);
  const start = cameraStart(text, camera);
  const copying = useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);
  // Fit short treatments to the visible page. Never shrink a long treatment
  // below reading size. Keep the native text cursor still during edits.
  useLayoutEffect(() => {
    const input = area.current!;
    const page = input.parentElement!;
    const syncScroll = () => {
      if (ink.current) ink.current.scrollTop = input.scrollTop;
      page.toggleAttribute("data-above", input.scrollTop > 1);
      page.toggleAttribute("data-more", input.scrollTop + input.clientHeight < input.scrollHeight - 1);
    };
    const measure = () => {
      if (!page.clientHeight) return;
      if (document.activeElement !== input) {
        page.style.removeProperty("--script-size");
        const natural = parseFloat(getComputedStyle(input).fontSize);
        for (let size = Math.floor(natural); size >= 17 && input.scrollHeight > input.clientHeight + 1; size--) {
          page.style.setProperty("--script-size", size + "px");
        }
      }
      setLong(input.scrollHeight > input.clientHeight + 1);
      syncScroll();
    };
    measure();
    const mark = ink.current?.querySelector("mark");
    if (framing && mark && document.activeElement !== input && mark.offsetHeight) {
      // Show the exact sentence being moved, even when the entire script
      // is taller than the page. A user can still scroll the whole draft.
      input.scrollTop = mark.offsetTop - Math.max(0, input.clientHeight - mark.offsetHeight) / 2;
      syncScroll();
    }
    const resize = new ResizeObserver(measure);
    resize.observe(page);
    input.addEventListener("blur", measure);
    input.addEventListener("scroll", syncScroll);
    return () => {
      resize.disconnect();
      input.removeEventListener("blur", measure);
      input.removeEventListener("scroll", syncScroll);
    };
  }, [expanded, text, framing]);
  const [message, setMessage] = useState<Handoff>();
  const valid = !!text.trim() && text.length <= PROMPT_LIMIT;
  useLayoutEffect(() => () => copying.current?.abort(), []);

  async function copy(open: boolean) {
    if (copying.current || !valid) return;
    const controller = new AbortController();
    copying.current = controller;
    const result = await transfer(text.trim(), open, controller.signal);
    if (controller.signal.aborted) return;
    copying.current = null;
    setMessage(result);
    if (result === "manual") {
      area.current?.focus();
      area.current?.select();
      area.current?.setSelectionRange(0, text.length);
    }
  }

  const open = message === "manual" || message === "blocked" || message === "copied";
  return (
    <div className="flow-review" data-expanded={expanded || undefined}>
      <div className="scene-page">
        <div className="flow-label">
          <label htmlFor={field}>Your Flow prompt</label>
          <small>{source.style === "auto" ? "" : STYLES[source.style] + " · "}{source.aspect}</small>
        </div>
        <div className="flow-script">
          <textarea ref={area} id={field} value={text} dir="auto" autoComplete="off" readOnly={!!clip}
            maxLength={PROMPT_LIMIT} spellCheck={false}
            onChange={(event) => {
              copying.current?.abort();
              copying.current = null;
              setMessage(undefined);
              change(event.target.value);
            }} />
          {/* Keep selection, editing and clipboard recovery in a native field. The tint
              is strictly the exact sentence streamed for this draft, while reading. */}
          {camera && start >= 0 && <div className="script-ink" ref={ink} dir="auto" aria-hidden="true">
            {text.slice(0, start)}<mark>{camera}</mark>{text.slice(start + camera.length)}
          </div>}
        </div>
        <div className="flow-caption">
          <span>{writer ? "Written with " + fullName(writer) : recovered && start >= 0 ? "Guide + Qwen camera note" : "Built-in guide"}</span>
          {(long || expanded) && <button type="button" aria-controls={field} aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? "Show desk" : "Expand"}</button>}
          {!long && !expanded && <label htmlFor={field}>{text.length > PROMPT_LIMIT - 150 ? (PROMPT_LIMIT - text.length) + " left" : clip ? "Rendered prompt" : "Tap to edit"}</label>}
        </div>
      </div>
      {exporting ? (
        <Shutter action={open ? "open" : "transfer"}
          label={open ? "Open Flow" : "Copy & open Flow"}
          onClick={() => copy(true)} disabled={!valid}
          caption={message ? messages[message] : "Paste into your Flow project and tap Generate."}
          left={<button className="flow-link" type="button" onClick={() => setExporting(false)}>Back</button>}
          right={<button className="flow-link" type="button" onClick={() => copy(false)} disabled={!valid}>
            {message && message !== "manual" ? "Copy again" : "Copy only"}
          </button>} />
      ) : (
        <>
          {__R2_FLOW__.render && !clip &&
            <button type="button" className="flow-link" onClick={replay ?? (() => project("studio"))} disabled={!valid}>
              {replay ? "Replay on device" : "Illustrate on device instead"}
            </button>}
          <FilmShutter brief={source} result={result} replay={replay} project={project} disabled={!valid}
            left={<button className="flow-link" type="button" onClick={back}>Edit idea</button>}
            right={<button className="flow-link" type="button" onClick={() => setExporting(true)}>Export prompt</button>} />
        </>
      )}
    </div>
  );
}
