import { BetaGuide } from "./BetaGuide.tsx";
import { useKeyboardNav } from "./navigation/useKeyboardNav.ts";
import { hostLabel } from "./office/environment.ts";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { BotId } from "./bots.ts";
import { FlowTicket } from "./flow/Ticket.tsx";
import type { Ticket } from "./flow/useDirector.ts";
import { Activity, Threads } from "./office/Live.tsx";
import { Office, ThreadOffice } from "./office/Office.tsx";
import { sampleMonitor } from "./office/sample.ts";
import { Playback } from "./office/Workbench.tsx";
import { useProject } from "./office/useProject.ts";
import { useStack } from "./office/useStack.ts";
import { Talk } from "./talk/Talk.tsx";
import { useConversation } from "./talk/useConversation.ts";
import { useLab, type Lab } from "./useLab.ts";
import { useViewport } from "./useViewport.ts";

import { Peek } from "./navigation/Peek.tsx";
import { Compass } from "./navigation/Compass.tsx";
import type { Tab } from "./navigation/compass.ts";

const SIMULATOR = ["office", "talk"] as const;
const MONITOR = ["office", "activity", "threads"] as const;
const LOCAL = ["office", "talk", "activity", "threads"] as const;

export function App() {
  useViewport();
  const lab = useLab();
  if ("unavailable" in lab) {
    return (
      <main className="app">
        <Brand />
        <div className="boot" role="status">
          <h2>{lab.unavailable ? "Studio Bus unavailable" : "Connecting to the Studio Bus…"}</h2>
          {lab.unavailable ? (
            <>
              <p>Check that the bus is running and the proxy has a read token. We’ll keep retrying.</p>
              <button type="button" onClick={() => window.location.reload()}>Retry now</button>
            </>
          ) : null}
        </div>
      </main>
    );
  }
  return lab.mode === "simulator" ? <Simulator lab={lab} /> : <Monitor lab={lab} />;
}

function useTabs(tabs: readonly Tab[], initial: Tab) {
  const current = (): Tab => window.location.hash === "#flow" ? "office" :
    tabs.find((item) => window.location.hash === "#" + item) ?? initial;
  const [tab, setTab] = useState(current);
  useEffect(() => {
    const sync = () => setTab(current());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [tabs, initial]);

  const select = useCallback((next: Tab) => {
    if (next === tab) return;
    window.history.pushState(null, "", "#" + next);
    setTab(next);
  }, [tab]);
  return { tab, tabs, select };
}

function useFollow(select: (tab: Tab) => void) {
  const [follow, setFollow] = useState<string | null>(null);
  const watch = useCallback((id: string) => {
    setFollow(id);
    select("office");
  }, [select]);
  const clear = useCallback(() => setFollow(null), []);
  return { follow, watch, clear };
}

function Monitor({ lab }: { lab: Lab }) {
  const nav = useTabs(MONITOR, "activity");
  const stack = useStack(nav.tab === "office", false);
  const { follow, watch, clear } = useFollow(nav.select);
  // Keep both monitor panels mounted so search, expanded rows and
  // scroll position survive a trip to the office.
  return (
    <Shell lab={lab} {...nav} ticket={stack.director.ticket} resume={stack.resume}>
      {{
        office: <ThreadOffice lab={lab} stack={stack} active={nav.tab === "office"} follow={follow}
          onRelease={clear} onThreads={() => nav.select("threads")} onActivity={() => nav.select("activity")} />,
        activity: <Activity lab={lab} onFollow={watch} />,
        threads: <Threads lab={lab} onFollow={watch} />,
      }}
    </Shell>
  );
}

function Simulator({ lab }: { lab: Lab }) {
  const [sample] = useState(() => lab.link === "local" ? { state: sampleMonitor(), link: "local" as const } : null);
  const nav = useTabs(sample ? LOCAL : SIMULATOR, "office");
  const { follow, watch, clear } = useFollow(nav.select);
  const [inspect, setInspect] = useState<BotId | null>(null);
  const [writing, setWriting] = useState(false);
  const stack = useStack(nav.tab === "office", !!sample);
  const { studio, show } = useProject(lab, nav.tab === "office" && !inspect && !follow && stack.slot === null && !stack.director.watching);
  const conversation = useConversation(studio, show?.start);
  const heard = conversation.entries.filter((entry) => entry.from !== "you").length;
  const [read, setRead] = useState(0);
  useEffect(() => {
    if (nav.tab === "talk") {
      setRead(heard);
      clear();
    }
    else setWriting(false);
    // A desktop inspector holds its actor in place. A keyboard visit to the
    // shelf must release that actor just as an outside pointer press does.
    if (nav.tab !== "office" || stack.slot !== null || stack.director.watching) setInspect(null);
  }, [nav.tab, heard, clear, stack.slot, stack.director.watching]);

  return (
    <Shell lab={studio} {...nav} ticket={stack.director.ticket} resume={stack.resume}
      sample={sample?.state} player={nav.tab === "office" && !stack.director.watching && !follow && show?.run &&
        <Playback show={show} run={show.run} onPick={setInspect} />}
      previewing={!!follow} unread={nav.tab !== "talk" && heard > read}>
      {{
        office: (
          <>
            <div className="studio-space" hidden={!!follow} inert={!!follow}>
              <Office
                lab={studio}
                stack={stack}
                show={show}
                active={!follow && nav.tab === "office"}
                open={inspect}
                onPick={setInspect}
                onTalk={() => nav.select("talk")}
                onWrite={() => {
                  conversation.setAbout(null);
                  setWriting(true);
                  nav.select("talk");
                }}
                onNudge={conversation.nudge}
                onTalkAbout={(bot) => {
                  conversation.setAbout(bot);
                  nav.select("talk");
                }}
              />
            </div>
            {sample && follow && (
              <ThreadOffice lab={sample} stack={stack} active={nav.tab === "office"} follow={follow}
                onRelease={clear} onThreads={() => nav.select("threads")} sample />
            )}
          </>
        ),
        talk: (
          <Talk
            active={nav.tab === "talk"}
            writing={writing}
            onSent={() => setWriting(false)}
            resumeFlow={stack.resumeFlow}
            filmWriter={stack.director.draft.writer}
            onFilm={sample && !stack.protectTake ? (idea) => {
              stack.project("studio", idea);
              nav.select("office");
            } : undefined}
            onDevelop={sample ? (idea) => {
              stack.develop(idea);
              nav.select("office");
            } : undefined}
            lab={studio}
            conversation={conversation}
            onVisit={(bot, orders) => {
              setInspect(orders && show ? show.watch(orders) : bot);
              nav.select("office");
            }}
          />
        ),
        activity: sample && <Activity lab={sample} sample onFollow={watch} />,
        threads: sample && <Threads lab={sample} sample onFollow={watch} />,
      }}
    </Shell>
  );
}

function Brand({ compact, onGuide }: { compact?: boolean; onGuide?: () => void }) {
  const title = <><b>R2-T3:</b> <span>One Step Closer to JARVIS</span></>;
  return (
    <h1 aria-label="R2-T3: One Step Closer to JARVIS" className={compact ? "visually-hidden" : "brand"}>
      {onGuide && !compact ? (
        <button className="guide-trigger" type="button" aria-label="Beta Guide" aria-haspopup="dialog"
          aria-keyshortcuts="?" onClick={onGuide}>{title}</button>
      ) : title}
    </h1>
  );
}

interface ShellProps {
  lab: Lab;
  tab: Tab;
  select: (next: Tab) => void;
  tabs: readonly Tab[];
  ticket: Ticket | null;
  resume: () => void;
  unread?: boolean;
  previewing?: boolean;
  player?: ReactNode;
  sample?: Lab["state"];
  children: Partial<Record<Tab, ReactNode>>;
}

function Shell({ lab, tab, select, tabs, ticket, resume, unread, previewing, player, sample, children }: ShellProps) {
  const [guide, setGuide] = useState(false);
  const openGuide = useCallback(() => setGuide(true), []);
  useKeyboardNav(tabs, lab.mode, select, openGuide);
  const previous = useRef(tab);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = tab;
    if (tab === last) return;
    // Direct travel from a desk or the radio hides the initiating button.
    // Keep tablist navigation, open dialogs and an intentionally focused field alone.
    const focus = document.activeElement;
    if (focus !== document.body && !document.getElementById("panel-" + last)?.contains(focus)) return;
    const panel = document.getElementById("panel-" + tab);
    (panel?.querySelector<HTMLElement>('[role="region"]') ?? panel)?.focus({ preventScroll: true });
  }, [tab]);
  return (
    <main className="app" data-tab={tab} data-playing={!!player || undefined}>
      <div className="identity">
        <Brand compact={!!player} onGuide={openGuide} />
        {player}
        <FlowTicket state={ticket} onOpen={() => { resume(); select("office"); }} />
      </div>
      {guide && <BetaGuide lab={lab} tabs={tabs} onClose={() => setGuide(false)} />}
      <Connection onGuide={player ? openGuide : undefined} link={lab.link} mode={lab.mode} sample={lab.link === "local" && (tab === "activity" || tab === "threads" || (tab === "office" && !!previewing))} />
      {tab === "office" && lab.state.environments && (
        <div className="host-health" role="status" aria-label="T3 environments">
          {lab.state.environments.map(host => (
            <span key={host.environmentId} data-live={lab.link === "live" && host.status === "live"}>
              <bdi>{hostLabel(host, lab.state.environments!)}</bdi> · {lab.link === "live" ? host.status : "disconnected"}
              {host.historyGapAt && " · History gap"}
            </span>
          ))}
        </div>
      )}
      <Compass tab={tab} tabs={tabs} select={select} unread={unread}
        peek={(view) => <Peek key={view} view={view} lab={lab} sample={sample} following={previewing} unread={unread} ticket={ticket} />} />
      <div className="panels">
        {tabs.map((id) => (
          <section key={id} role="tabpanel" tabIndex={-1} id={"panel-" + id} aria-labelledby={"tab-" + id} hidden={tab !== id} inert={tab !== id}>
            {children[id]}
          </section>
        ))}
      </div>
    </main>
  );
}

type ConnectionProps = Pick<Lab, "link" | "mode"> & { sample: boolean; onGuide?: () => void };

function connection({ link, mode, sample }: ConnectionProps) {
  if (sample) return ["T3 preview", "These example threads are read only. No T3 account is connected."];
  if (link === "reconnecting") return ["Reconnecting", "Showing the last snapshot. Reload if you switched bus modes."];
  if (link === "local") return ["Local simulator", "This studio runs in your browser. Activity and Threads show sample T3 data."];
  if (mode === "t3-live") return ["T3 · Read only", "Connected to T3 Code. Review and respond in T3."];
  if (mode === "t3-degraded") return ["T3 · Stale", "T3 Code has not synced. Check the endpoint and read token with pnpm run doctor."];
  return ["Simulator", "The Studio Bus is simulating this session. No real work runs."];
}

function Connection(props: ConnectionProps) {
  const [open, setOpen] = useState(false);
  const [label, detail] = connection(props);
  return (
    <span className="connection" data-good={props.link === "live" && props.mode === "t3-live"} data-open={open}>
      <button
        type="button"
        aria-label={label}
        aria-describedby="connection-text"
        aria-haspopup={props.onGuide ? "dialog" : undefined}
        aria-description={props.onGuide ? "Open Beta Guide" : undefined}
        onClick={props.onGuide ?? (() => setOpen((value) => !value))}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
      >
        <i aria-hidden="true" />
        <span aria-live="polite">{label}</span>
      </button>
      <span role="tooltip" id="connection-text">{detail}</span>
    </span>
  );
}
