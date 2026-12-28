import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { placeName, type Bot, type Zone } from "../bots.ts";
import { DOT_SKINS, DOT_SKIN_IDS, setDotSkin, useDotSkin } from "../dotSkins.ts";
import { useMedia } from "../useMedia.ts";
import type { Place } from "./stage.ts";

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

/** Only anchor a card to the floor if there's room above the roster. */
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
  const asSheet = !useMedia("(min-width: 760px) and (min-height: 600px)");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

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
      return;
    }
    const position = () => {
      const width = element.offsetWidth;
      const gap = place.reach + 12;
      const right = place.x + gap + width <= room.width - 8;
      const left = right ? place.x + gap : Math.max(8, place.x - gap - width);
      const top = Math.min(place.y - figureHeight - 24, room.height - element.offsetHeight - 8);
      element.style.left = `${Math.min(left, room.width - width - 8)}px`;
      element.style.top = `${Math.max(8, top)}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(element);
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
    if (note && !disconnected) void attempt(() => onNudge(note), onClose);
  };

  const away = bot.mood === "away";
  const paused = bot.mood === "paused";
  const where = place.walking ? WALKING_TO[place.zone] : placeName(place.zone, bot.task).replace(/^./, (letter) => letter.toUpperCase());

  return (
    <dialog
      ref={dialog}
      className="inspector"
      data-bot={bot.id}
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
          <BotFigure bot={bot.id} asleep={paused || away} />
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
            : !away && <p id="inspector-place" className="now-place">{paused ? `Nudging resumes ${bot.name}.` : where}</p>}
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
              id="nudge-text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={`Task for ${bot.name}`}
              autoComplete="off"
              enterKeyHint="send"
              aria-describedby={paused ? "inspector-place" : undefined}
              disabled={away}
            />
            <button type="submit" className="solid" disabled={disconnected || away || busy || !text.trim()}>
              Nudge
            </button>
          </form>
          <div className="choices">
            <button type="button" disabled={disconnected || away || busy} onClick={() => void attempt(() => onPause(!paused))}>
              {paused ? "Resume" : "Pause"}
            </button>
            <button type="button" onClick={onTalkAbout}>
              Talk about this
            </button>
          </div>
          {problem ? (
            <p className="problem" role="alert">
              {problem}
            </p>
          ) : null}
        </div>
        {bot.id === "dot" ? <SkinPicker /> : null}
      </div>
    </dialog>
  );
}

/** Each swatch is Dot wearing that skin. Picking one changes Dot everywhere straight away. */
function SkinPicker() {
  const current = useDotSkin();
  return (
    <div className="skins">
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
