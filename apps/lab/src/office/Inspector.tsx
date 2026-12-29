import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { placeName, type Bot, type Zone } from "../bots.ts";
import { DOT_SKINS, DOT_SKIN_IDS, setDotSkin, useDotSkin } from "../dotSkins.ts";
import { useMedia } from "../useMedia.ts";
import type { Place } from "./stage.ts";
import "./inspector.css";

const WALKING_TO: Record<Zone, string> = {
  desk: "Walking back to the desk",
  table: "Walking to the war-room table",
  board: "Walking to the whiteboard",
  nook: "Walking to the coffee nook",
};

function headline(bot: Bot): string {
  switch (bot.mood) {
    case "away":
      return "Hasn’t checked in on the Studio Bus yet";
    case "waiting":
      return bot.speech ? `Needs your OK: ${bot.speech}` : "Needs your OK";
    case "paused":
      return bot.task ? `Paused: ${bot.task}` : "Paused";
    case "blocked":
      return bot.task ? `Blocked: ${bot.task}` : "Blocked";
    case "idle":
      return "Standing by";
    default:
      return bot.task || "Working";
  }
}

/** Keep the cast visible over the horizon on phones. Beside a larger
 * stage we can anchor the controls directly to the selected character. */
export function Inspector({
  bot,
  disconnected,
  place,
  room,
  figureHeight,
  onClose,
  onNudge,
  onPause,
  onTalkAbout,
}: {
  bot: Bot;
  disconnected: boolean;
  place: Place;
  room: { width: number; height: number };
  figureHeight: number;
  onClose: () => void;
  onNudge: (text: string) => Promise<void>;
  onPause: (paused: boolean) => Promise<void>;
  onTalkAbout: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const asSheet = !useMedia("(min-width: 760px) and (min-height: 600px)");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [wardrobe, setWardrobe] = useState(false);

  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement as HTMLElement | null;
    if (asSheet) element.showModal();
    else element.show();
    return () => {
      element.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [asSheet]);

  // Next to the bot, on whichever side has room, and never outside the office.
  useLayoutEffect(() => {
    const element = dialog.current!;
    if (asSheet) {
      element.style.left = "";
      element.style.top = "";
      // Safari may raise the keyboard after focusing the field. Keep
      // scrolling local to the dialog, leaving the office in place.
      const observer = new ResizeObserver(() => {
        if (!input.current || document.activeElement !== input.current) return;
        const frame = element.getBoundingClientRect();
        const field = input.current.getBoundingClientRect();
        if (field.bottom > frame.bottom) element.scrollTop += field.bottom - frame.bottom + 6;
        else if (field.top < frame.top) element.scrollTop -= frame.top - field.top + 6;
      });
      observer.observe(element);
      return () => observer.disconnect();
    }
    const floor = element.parentElement!;
    const position = () => {
      // The stage updates its transforms after resizing the room. Measure
      // the held actor here so a rotation cannot leave us at its old desk.
      const bounds = floor.getBoundingClientRect();
      const actor = floor.querySelector('.walker[aria-expanded="true"]')?.getBoundingClientRect();
      const x = actor ? actor.left - bounds.left + actor.width / 2 : place.x;
      const y = actor ? actor.bottom - bounds.top : place.y;
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const gap = Math.max(place.reach, (actor?.width ?? 0) / 2) + 12;
      const maxLeft = room.width - width - 8;
      const maxTop = room.height - height - 8;
      let left = x + gap;
      let top = y - figureHeight - 24;
      if (left > maxLeft) left = x - gap - width;
      if (left < 8) {
        // A tablet in portrait may have more space below the character.
        left = x - width / 2;
        top = y + 12 <= maxTop ? y + 12 : y - figureHeight - height - 12;
      }
      element.style.left = `${Math.max(8, Math.min(left, maxLeft))}px`;
      element.style.top = `${Math.max(8, Math.min(top, maxTop))}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(element);
    observer.observe(floor);
    return () => observer.disconnect();
  }, [asSheet, place.x, place.y, place.reach, room.width, room.height, figureHeight]);

  useEffect(() => {
    if (asSheet) return;
    const press = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!dialog.current?.contains(target) && !target.closest("[data-pick]")) onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", press);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("keydown", key);
    };
  }, [asSheet, onClose]);

  const attempt = async (work: () => Promise<void>, done?: () => void) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      done?.();
    } catch (error) {
      setProblem(`That didn’t go through: ${error instanceof Error ? error.message : "something went wrong"}.`);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const note = text.trim();
    if (note && !disconnected && !busy && bot.mood !== "away" && bot.mood !== "paused") void attempt(() => onNudge(note), onClose);
  };

  const away = bot.mood === "away";
  const paused = bot.mood === "paused";
  const where = place.walking ? WALKING_TO[place.zone] : placeName(place.zone, bot.task).replace(/^./, (letter) => letter.toUpperCase());

  return (
    <dialog
      ref={dialog}
      className="inspector"
      data-bot={bot.id}
      data-mood={disconnected ? "away" : bot.mood}
      data-sheet={asSheet || undefined}
      aria-labelledby="inspector-name"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (asSheet && event.target === dialog.current) onClose();
      }}
    >
      <div className="inspector-body">
        <header>
          <div className="inspect-avatar" aria-hidden="true">
            <svg viewBox="0 0 88 30" fill="none" stroke="currentColor">
              <ellipse cx="44" cy="15" rx="40" ry="12" strokeDasharray="1.2 4" opacity=".6" />
              <ellipse cx="44" cy="15" rx="32" ry="9" opacity=".65" />
              <ellipse cx="44" cy="15" rx="23" ry="6" fill="currentColor" opacity=".23" />
              <path d="M73 6Q73 12 79 12Q73 12 73 18Q73 12 67 12Q73 12 73 6" fill="currentColor" />
            </svg>
            <BotFigure bot={bot.id} asleep={paused || away} />
          </div>
          <div>
            <h2 id="inspector-name">{bot.name}</h2>
            <p>{bot.role}</p>
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m5 5 10 10M15 5 5 15" />
            </svg>
          </button>
        </header>

        <div className="now" aria-live="polite">
          <p className="now-task">{headline(bot)}</p>
          {disconnected ? <p id="inspector-place" className="now-place">Last known status. Reconnecting to the simulator…</p>
            : !away && <p id="inspector-place" className="now-place">{paused ? `Resume ${bot.name} before sending a nudge.` : where}</p>}
          {bot.brief.length > 0 && bot.mood !== "idle" && !away ? (
            <div className="now-brief">
              {bot.brief.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          ) : null}
        </div>

        <div className="inspector-actions">
          <form className="nudge" onSubmit={submit}>
            <label htmlFor="nudge-text" className="visually-hidden">
              Nudge {bot.name}
            </label>
            <input
              ref={input}
              id="nudge-text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={`Task for ${bot.name}`}
              autoComplete="off"
              enterKeyHint="send"
              aria-describedby={paused ? "inspector-place" : undefined}
              disabled={away}
            />
            <button type="submit" className="solid" disabled={disconnected || away || paused || busy || !text.trim()}>
              Nudge
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10H17M11 4L17 10L11 16" /></svg>
            </button>
          </form>
          <div className="choices">
            <button type="button" disabled={disconnected || away || busy} onClick={() => void attempt(() => onPause(!paused))}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                {paused ? <path d="M6 3 16 10 6 17Z" /> : <path d="M6 4V16M14 4V16" strokeWidth="3" />}
              </svg>
              {paused ? "Resume" : "Pause"}
            </button>
            <button type="button" onClick={onTalkAbout}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3 17 4 13A7.5 7.5 0 1 1 7 16ZM7 9.5H7.1M10 9.5H10.1M13 9.5H13.1" />
              </svg>
              Talk about this
            </button>
            {bot.id === "dot" && (
              <button type="button" aria-expanded={wardrobe} aria-controls={wardrobe ? "inspector-skins" : undefined}
                onClick={() => setWardrobe(!wardrobe)}>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <circle cx="10" cy="10" r="7.5" />
                  <path d="M10 2.5A7.5 7.5 0 0 1 10 17.5Z" fill="currentColor" />
                </svg>
                Skin
              </button>
            )}
          </div>
          {problem ? (
            <p className="problem" role="alert">
              {problem}
            </p>
          ) : null}
        </div>
        {wardrobe && <SkinPicker />}
      </div>
    </dialog>
  );
}

/** Each swatch is Dot wearing that skin. Picking one changes Dot everywhere straight away. */
function SkinPicker() {
  const current = useDotSkin();
  const picker = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    picker.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div className="skins" id="inspector-skins" ref={picker}>
      <p>
        <span id="skins-label">Skin</span>
        <span>{DOT_SKINS[current].name}</span>
      </p>
      <div className="skin-row" role="group" aria-labelledby="skins-label">
        {DOT_SKIN_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === current}
            aria-label={DOT_SKINS[id].name}
            title={DOT_SKINS[id].name}
            onClick={() => setDotSkin(id)}
          >
            <BotFigure bot="dot" skin={id} />
          </button>
        ))}
      </div>
    </div>
  );
}
