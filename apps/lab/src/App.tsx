import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Activity, Threads } from "./office/Live.tsx";
import { Office } from "./office/Office.tsx";
import { Talk } from "./talk/Talk.tsx";
import { useConversation } from "./talk/useConversation.ts";
import { useLab, type Lab } from "./useLab.ts";
import { useViewport } from "./useViewport.ts";

const SIM_TABS = ["Talk to R2-T3", "The Office"] as const;
const LIVE_TABS = ["Activity", "Threads"] as const;
type Tab = 0 | 1;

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

function Monitor({ lab }: { lab: Lab }) {
  const [tab, select] = useState<Tab>(() => window.location.hash === "#threads" ? 1 : 0);
  return (
    <Shell lab={lab} tab={tab} select={select} tabs={LIVE_TABS} hash="#threads">
      {tab === 0 ? <Activity lab={lab} /> : null}
      {tab === 1 ? <Threads lab={lab} /> : null}
    </Shell>
  );
}

function Simulator({ lab }: { lab: Lab }) {
  const conversation = useConversation(lab);
  const [tab, select] = useState<Tab>(() => window.location.hash === "#office" ? 1 : 0);
  const heard = conversation.entries.filter((entry) => entry.from !== "you").length;
  const [read, setRead] = useState(0);
  useEffect(() => {
    if (tab === 0) setRead(heard);
  }, [tab, heard]);

  return (
    <Shell lab={lab} tab={tab} select={select} tabs={SIM_TABS} hash="#office" unread={tab === 1 && heard > read}>
      <Talk active={tab === 0} lab={lab} conversation={conversation} />
      {tab === 1 ? (
        <Office
          lab={lab}
          onNudge={conversation.nudge}
          onTalkAbout={(bot) => {
            conversation.setAbout(bot);
            select(0);
          }}
        />
      ) : null}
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
  select: (tab: Tab) => void;
  tabs: readonly [string, string];
  hash: string;
  unread?: boolean;
  children: [ReactNode, ReactNode];
}

function Shell({ lab, tab, select, tabs, hash, unread, children }: ShellProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", pathname + search + (tab === 1 ? hash : ""));
  }, [tab, hash]);

  const onTabKey = (event: KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : tab === 0 ? 1 : 0;
    select(next);
    buttons.current[next]?.focus();
  };

  return (
    <main className="app">
      <Brand />
      <Connection link={lab.link} mode={lab.mode} />
      <div className="tabs" role="tablist" aria-label="R2-T3" onKeyDown={onTabKey}>
        {tabs.map((label, index) => (
          <button
            key={label}
            ref={(element) => { buttons.current[index] = element; }}
            type="button"
            role="tab"
            id={`tab-${index}`}
            aria-controls={`panel-${index}`}
            aria-selected={tab === index}
            tabIndex={tab === index ? 0 : -1}
            onClick={() => select(index === 0 ? 0 : 1)}
          >
            <TabIcon first={index === 0} monitor={lab.mode !== "simulator"} />
            <span>{label}</span>
            {index === 0 && unread ? (
              <span className="unread"><span className="visually-hidden">New message</span></span>
            ) : null}
          </button>
        ))}
      </div>
      <div className="panels">
        {children.map((content, index) => (
          <section key={tabs[index]} role="tabpanel" id={`panel-${index}`} aria-labelledby={`tab-${index}`} hidden={tab !== index}>
            {content}
          </section>
        ))}
      </div>
    </main>
  );
}

function connection({ link, mode }: Pick<Lab, "link" | "mode">) {
  if (link === "reconnecting") return ["Reconnecting", "Showing the last snapshot. Reload if you switched bus modes."];
  if (link === "local") return ["Local simulator", "The demo runs in this browser. Nothing is sent to T3 Code."];
  if (mode === "t3-live") return ["T3 · Read only", "Connected to T3 Code. Review and respond in T3."];
  if (mode === "t3-degraded") return ["T3 · Stale", "T3 Code has not synced. Check the endpoint and read token with pnpm run doctor."];
  return ["Simulator", "The Studio Bus is simulating this session. No real work runs."];
}

function Connection({ link, mode }: Pick<Lab, "link" | "mode">) {
  const [open, setOpen] = useState(false);
  const [label, detail] = connection({ link, mode });
  return (
    <span className="connection" data-good={link === "live" && mode === "t3-live"} data-open={open}>
      <button
        type="button"
        aria-describedby="connection-text"
        onClick={() => setOpen((value) => !value)}
        onFocus={(event) => event.target.matches(":focus-visible") && setOpen(true)}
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

function TabIcon({ first, monitor }: { first: boolean; monitor: boolean }) {
  const path = monitor
    ? first ? "M2 12h5l3-8 4 16 3-8h5" : "M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11"
    : first ? "M12 4.5c-4.7 0-8.5 3-8.5 6.9 0 2.2 1.2 4.1 3.1 5.4l-.7 3.2 3.6-1.9c.8.2 1.6.3 2.5.3 4.7 0 8.5-3.1 8.5-7s-3.8-6.9-8.5-6.9z"
      : "M3.5 19.5v-15h17v15h-5M3.5 19.5h7M3.5 11H9M13 4.5V9M10.5 19.5a5 5 0 0 1 5-5v5";
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>;
}
