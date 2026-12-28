import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { BotId } from "./bots.ts";
import { FlowTicket } from "./flow/Ticket.tsx";
import type { Ticket } from "./flow/useDirector.ts";
import { Activity, Threads } from "./office/Live.tsx";
import { Office, ThreadOffice } from "./office/Office.tsx";
import { sampleMonitor } from "./office/sample.ts";
import { useProject } from "./office/useProject.ts";
import { useStack } from "./office/useStack.ts";
import { Talk } from "./talk/Talk.tsx";
import { useConversation } from "./talk/useConversation.ts";
import { useLab, type Lab } from "./useLab.ts";
import { useViewport } from "./useViewport.ts";

const LABELS = { office: "The Office", talk: "Talk to R2-T3", activity: "Activity", threads: "Threads" };
type Tab = keyof typeof LABELS;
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
        office: <ThreadOffice lab={lab} stack={stack} active={nav.tab === "office"} follow={follow} onRelease={clear} onThreads={() => nav.select("threads")} />,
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
  const { studio, show } = useProject(lab, nav.tab === "office" && !inspect && !follow && stack.slot === null);
  const conversation = useConversation(studio, show?.start);
  const heard = conversation.entries.filter((entry) => entry.from !== "you").length;
  const [read, setRead] = useState(0);
  useEffect(() => {
    if (nav.tab === "talk") {
      setRead(heard);
      clear();
    }
    else setWriting(false);
    if (nav.tab !== "office") setInspect(null);
  }, [nav.tab, heard, clear]);

  return (
    <Shell lab={lab} {...nav} ticket={stack.director.ticket} resume={stack.resume}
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
            resumeFlow={!!stack.director.ticket}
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

function Brand() {
  return (
    <h1 className="brand">
      R2-T3: <span>One Step Closer to JARVIS</span>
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
  children: Partial<Record<Tab, ReactNode>>;
}

function Shell({ lab, tab, select, tabs, ticket, resume, unread, previewing, children }: ShellProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    const color = tab === "office" ? "#10212d" : "#f6f5f3";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  }, [tab]);
  const onTabKey = (event: KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : (tabs.indexOf(tab) + step + tabs.length) % tabs.length;
    select(tabs[next]!);
    buttons.current[next]?.focus();
  };

  return (
    <main className="app" data-tab={tab}>
      <div className="identity">
        <Brand />
        <FlowTicket state={ticket} onOpen={() => { resume(); select("office"); }} />
      </div>
      <Connection link={lab.link} mode={lab.mode} sample={lab.link === "local" && (tab === "activity" || tab === "threads" || (tab === "office" && !!previewing))} />
      <div className="tabs" role="tablist" aria-label="R2-T3" onKeyDown={onTabKey}>
        {tabs.map((id, index) => (
          <button
            key={id}
            ref={(element) => { buttons.current[index] = element; }}
            type="button"
            role="tab"
            id={"tab-" + id}
            aria-controls={"panel-" + id}
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => select(id)}
          >
            <TabIcon tab={id} />
            <span>{id === "talk" ? <>Talk<span className="visually-hidden"> to R2-T3</span></> : LABELS[id]}</span>
            {id === "talk" && unread ? (
              <span className="unread"><span className="visually-hidden">New message</span></span>
            ) : null}
          </button>
        ))}
      </div>
      <div className="panels">
        {tabs.map((id) => (
          <section key={id} role="tabpanel" id={"panel-" + id} aria-labelledby={"tab-" + id} hidden={tab !== id} inert={tab !== id}>
            {children[id]}
          </section>
        ))}
      </div>
    </main>
  );
}

type ConnectionProps = Pick<Lab, "link" | "mode"> & { sample: boolean };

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
        aria-describedby="connection-text"
        onClick={() => setOpen((value) => !value)}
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

const ICONS: Record<Tab, string> = {
  office: "M3 9l9-6 9 6v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 14h10M8 14v4m8-4v4M10 11h4",
  talk: "M12 4.5c-4.7 0-8.5 3-8.5 6.9 0 2.2 1.2 4.1 3.1 5.4l-.7 3.2 3.6-1.9c.8.2 1.6.3 2.5.3 4.7 0 8.5-3.1 8.5-6.9s-3.8-6.9-8.5-6.9z",
  activity: "M2 12h5l3-8 4 16 3-8h5",
  threads: "M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11",
};

function TabIcon({ tab }: { tab: Tab }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[tab]} /></svg>;
}
