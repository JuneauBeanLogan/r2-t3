import { useCallback, useEffect, useRef, useState } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { PROFILES, type BotId } from "../bots.ts";

/** Where a bot stands when you call it over: on the top edge of the message field. */

export interface Performer {
  bot: BotId;
  /** here: ran in and is listening. away: sprinting off to the office. */
  phase: "here" | "away";
  cue: string | null;
}

const CUES: Record<BotId, string> = {
  dot: "Got my notepad.",
  claude: "Ready.",
  grokbot: "Ready to roll.",
  muse: "Listening…",
};

/** As long as the sprint in talk.css, plus a moment to read the last line. */
const EXIT_MS = 1400;

/** Keeps bots on stage long enough to leave it properly after the words that called them are gone. */
export function usePerformers(called: BotId[]): { performers: Performer[]; leave: (going: Performer[]) => void } {
  const [leaving, setLeaving] = useState<Performer[]>([]);
  const timer = useRef<number | undefined>(undefined);

  const leave = useCallback((going: Performer[]) => {
    window.clearTimeout(timer.current);
    setLeaving(going);
    timer.current = window.setTimeout(() => setLeaving([]), EXIT_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    performers: [
      ...called.map((bot): Performer => ({ bot, phase: "here", cue: CUES[bot] })),
      ...leaving.filter((performer) => !called.includes(performer.bot)),
    ],
    leave,
  };
}

export function SummonStage({ performers }: { performers: Performer[] }) {
  // One line at a time: the latest bot with something to say. Screen readers still get them all.
  const listening = performers.map(({ phase }) => phase).lastIndexOf("here");
  const speaker = listening >= 0 ? listening : performers.map(({ cue }) => cue !== null).lastIndexOf(true);
  return (
    <div className="summons" data-open={performers.length > 0} role="status">
      <div className="summons-fold">
        <div className="performers" data-crowded={performers.length > 2}>
          {performers.map(({ bot, phase, cue }, index) => (
            <div key={bot} className="performer" data-bot={bot} data-phase={phase} data-walking="true">
              {/* A fresh figure for each phase, so its stride starts over. */}
              <BotFigure key={phase} bot={bot} />
              {cue ? (
                <p className={index === speaker ? "cue" : "visually-hidden"}>
                  <strong>{PROFILES[bot].name}</strong> {cue}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
