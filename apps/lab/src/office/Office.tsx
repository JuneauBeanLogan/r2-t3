import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BotFigure } from "../BotFigure.tsx";
import type { BotId } from "../bots.ts";
import type { Lab } from "../useLab.ts";
import { useMedia } from "../useMedia.ts";
import { Inspector } from "./Inspector.tsx";
import { TALL, WIDE, type Plan } from "./plan.ts";
import { Room } from "./Room.tsx";
import { Stage } from "./stage.ts";
import "./office.css";

/** Below this the figures get hard to read, so the page scrolls instead of shrinking further. */
const SMALLEST: Record<Plan["id"], number> = { wide: 0.55, tall: 0.8 };
const LARGEST = 1.7;

interface Fit {
  plan: Plan;
  scale: number;
}

function fit(width: number, height: number): Fit {
  const plan = width > height * 1.05 && width >= 640 ? WIDE : TALL;
  const wanted = Math.max(SMALLEST[plan.id], height / plan.height);
  return { plan, scale: Math.min(width / plan.width, wanted, LARGEST) };
}

export function Office({
  lab,
  onNudge,
  onTalkAbout,
}: {
  lab: Lab;
  onNudge: (bot: BotId, text: string) => Promise<void>;
  onTalkAbout: (bot: BotId) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Fit | null>(null);
  const [stage] = useState(() => new Stage(WIDE));
  const [open, setOpen] = useState<BotId | null>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");

  useLayoutEffect(() => {
    const element = host.current!;
    const update = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(element);
      setView(fit(element.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight), element.clientHeight));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => stage.setReduced(reduced), [stage, reduced]);
  useLayoutEffect(() => stage.setBots(lab.bots), [stage, lab.bots]);
  useLayoutEffect(() => stage.hold(open), [stage, open]);

  const labels = lab.bots.map((bot) => bot.label).join("|");
  useLayoutEffect(() => {
    stage.measure();
    if (view) stage.layout(view.plan, view.scale);
  }, [stage, view, labels]);

  useEffect(() => {
    if (reduced) return;
    stage.start();
    return () => stage.stop();
  }, [stage, reduced]);

  // Web fonts change bubble widths once they arrive.
  useEffect(() => {
    let current = true;
    void document.fonts.ready.then(() => current && stage.measure());
    return () => {
      current = false;
    };
  }, [stage]);

  const close = useCallback(() => setOpen(null), []);
  const selected = lab.bots.find((bot) => bot.id === open);
  const plan = view?.plan ?? WIDE;
  const scale = view?.scale ?? 0;

  return (
    <div className="office">
      <div className="floor" ref={host}>
        <div className="room" data-plan={plan.id} style={{ width: plan.width * scale, height: plan.height * scale }}>
          <Room plan={plan} />
          {lab.bots.map((bot, index) => (
            <button
              key={bot.id}
              type="button"
              className="walker"
              ref={(element) => stage.attach(bot.id, "figure", element)}
              data-bot={bot.id}
              data-pick={bot.id}
              data-mood={bot.mood}
              aria-label={`${bot.name}: ${bot.label}`}
              aria-haspopup="dialog"
              aria-expanded={open === bot.id}
              onClick={() => setOpen(bot.id)}
              style={
                {
                  "--figure-width": `${48 * plan.figure * scale}px`,
                  "--figure-height": `${60 * plan.figure * scale}px`,
                  "--offbeat": `${index * -1.3}s`,
                } as React.CSSProperties
              }
            >
              <BotFigure bot={bot.id} asleep={bot.mood === "paused" || bot.mood === "away"} />
            </button>
          ))}
          <div className="bubbles" aria-hidden="true">
            {lab.bots.map((bot) => (
              <span key={bot.id} className="bubble" data-bot={bot.id} data-mood={bot.mood} ref={(element) => stage.attach(bot.id, "bubble", element)}>
                {bot.label}
              </span>
            ))}
          </div>
          {selected ? (
            <Inspector
              key={selected.id}
              bot={selected}
              place={stage.whereIs(selected.id)}
              room={{ width: plan.width * scale, height: plan.height * scale }}
              figureHeight={60 * plan.figure * scale}
              onClose={close}
              onNudge={(text) => onNudge(selected.id, text)}
              onPause={(paused) => lab.setPaused(selected.id, paused)}
              onTalkAbout={() => onTalkAbout(selected.id)}
            />
          ) : null}
        </div>
      </div>
      <div className="roster" role="group" aria-label="Bots">
        {lab.bots.map((bot) => (
          <button
            key={bot.id}
            type="button"
            data-bot={bot.id}
            data-pick={bot.id}
            aria-haspopup="dialog"
            aria-expanded={open === bot.id}
            onClick={() => setOpen(bot.id)}
          >
            <BotFigure bot={bot.id} asleep={bot.mood === "paused" || bot.mood === "away"} />
            {bot.name}
          </button>
        ))}
      </div>
    </div>
  );
}
