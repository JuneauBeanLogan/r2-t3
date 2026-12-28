import { BotFigure } from "../BotFigure.tsx";
import type { Ticket } from "../flow/useDirector.ts";
import { threadCounts } from "../office/Live.tsx";
import { Orbits } from "../office/Orbits.tsx";
import type { Lab } from "../useLab.ts";
import { VIEWS, type Tab } from "./compass.ts";
import { ViewMark } from "./Lens.tsx";
import "./peek.css";

interface Props {
  view: Tab;
  lab: Pick<Lab, "mode" | "bots" | "state" | "link">;
  sample?: Lab["state"];
  following?: boolean;
  unread?: boolean;
  ticket: Ticket | null;
}

const projector = {
  filming: "Making your film", premiere: "Your film is ready",
  writing: "Writing your Flow prompt", framing: "Camera note ready",
  ready: "Flow draft ready", attention: "Check the projector",
};

// Read only aggregate information here. Peeking never mounts or opens
// the destination, marks messages read or projects private draft text.
export function Peek({ view, lab, sample, following, unread, ticket }: Props) {
  const local = lab.mode === "simulator";
  const studio = local && (view === "talk" || (view === "office" && !following));
  const stale = !(sample && !studio) && (lab.link === "reconnecting" || lab.mode === "t3-degraded");
  const mode = stale ? "Updates paused" : studio ? "Simulator" : sample ? "Sample data" : "T3 · Read only";
  const state = sample ?? lab.state;
  const counts = studio ? null : threadCounts(state);
  const working = counts?.working ?? lab.bots.filter(bot => bot.mood === "working").length;
  const alerts = counts ? counts.request + counts.blocked :
    lab.bots.filter(bot => bot.mood === "waiting" || bot.mood === "blocked").length;
  const detail = stale ? "Showing the last known status"
    : view === "talk" ? unread ? "New replies" : "Call a teammate by name"
    : view === "office" && ticket ? projector[ticket]
    : view === "activity" ? state.milestones.length + (state.milestones.length === 1 ? " recent update" : " recent updates")
    : working + " working · " + alerts + (alerts === 1 ? " alert" : " alerts");

  return <div className="peek" data-stale={stale}>
    <div className="peek-art">
      {counts ? <Orbits counts={counts} /> : view === "talk" ? <ViewMark view={view} /> :
        lab.bots.map(bot => <BotFigure key={bot.id} bot={bot.id} asleep={bot.mood !== "working"} />)}
    </div>
    <small>{mode}</small>
    <strong>{VIEWS[view]}</strong>
    <span>{detail}</span>
  </div>;
}
