import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Office } from "./office/Office.tsx";
import { Talk } from "./talk/Talk.tsx";
import { useConversation } from "./talk/useConversation.ts";
import { useLab, type Lab } from "./useLab.ts";
import { useViewport } from "./useViewport.ts";

const TABS = [
  { id: "talk", label: "Talk to R2-T3" },
  { id: "office", label: "The Office" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function App() {
  useViewport();
  const lab = useLab();
  const conversation = useConversation(lab);
  const [tab, setTab] = useState<TabId>(() => (window.location.hash === "#office" ? "office" : "talk"));
  const tabs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  // Keep the tab through a reload.
  useEffect(() => {
    window.history.replaceState(null, "", tab === "office" ? "#office" : window.location.pathname + window.location.search);
  }, [tab]);

  const heard = conversation.entries.filter((entry) => entry.from !== "you").length;
  const [read, setRead] = useState(0);
  useEffect(() => {
    if (tab === "talk") setRead(heard);
  }, [tab, heard]);
  const unread = tab !== "talk" && heard > read;

  const onTabKey = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const index = TABS.findIndex((item) => item.id === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length]!.id;
    setTab(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="app">
      <header className="top">
        <h1>R2-T3</h1>
        <ConnectionDot link={lab.link} mode={lab.mode} />
      </header>

      <div className="tabs" role="tablist" aria-label="R2-T3" onKeyDown={onTabKey}>
        {TABS.map((item) => (
          <button
            key={item.id}
            ref={(element) => {
              tabs.current[item.id] = element;
            }}
            type="button"
            role="tab"
            id={`tab-${item.id}`}
            aria-controls={`panel-${item.id}`}
            aria-selected={tab === item.id}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
          >
            <TabIcon tab={item.id} />
            <span>{item.label}</span>
            {item.id === "talk" && unread ? (
              <span className="unread">
                <span className="visually-hidden">New message</span>
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <main>
        <section role="tabpanel" id="panel-talk" aria-labelledby="tab-talk" hidden={tab !== "talk"}>
          <Talk active={tab === "talk"} lab={lab} conversation={conversation} />
        </section>
        <section role="tabpanel" id="panel-office" aria-labelledby="tab-office" hidden={tab !== "office"}>
          {tab === "office" ? (
            <Office
              lab={lab}
              onNudge={conversation.nudge}
              onTalkAbout={(bot) => {
                conversation.setAbout(bot);
                setTab("talk");
              }}
            />
          ) : null}
        </section>
      </main>
    </div>
  );
}

function connectionText({ link, mode }: Pick<Lab, "link" | "mode">): string {
  if (link === "reconnecting") return "Reconnecting to the Studio Bus";
  if (link === "local") return "Local studio. The bots are rehearsing in your browser.";
  if (mode === "t3-live") return "Live on the Studio Bus";
  if (mode === "t3-degraded") return "On the Studio Bus, but T3 Code isn’t answering";
  return "On the Studio Bus, running its simulator";
}

function ConnectionDot({ link, mode }: Pick<Lab, "link" | "mode">) {
  const [open, setOpen] = useState(false);
  const good = link === "live" && mode !== "t3-degraded";
  return (
    <span className="connection" data-good={good} data-open={open}>
      <button
        type="button"
        aria-label="Connection"
        aria-describedby="connection-text"
        onClick={() => setOpen((value) => !value)}
        onFocus={(event) => event.target.matches(":focus-visible") && setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
      >
        <i />
      </button>
      <span role="tooltip" id="connection-text">
        {connectionText({ link, mode })}
      </span>
    </span>
  );
}

function TabIcon({ tab }: { tab: TabId }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {tab === "talk" ? (
        <path d="M12 4.500c-4.7 0-8.5 3-8.5 6.9 0 2.2 1.2 4.1 3.1 5.400l-.7 3.2 3.6-1.900c.8.2 1.6.3 2.5.3 4.7 0 8.5-3.1 8.5-7s-3.8-6.9-8.5-6.900z" />
      ) : (
        <path d="M3.5 19.500v-15h17v15h-5M3.5 19.500h7M3.5 11h5.500M13 4.500V9M10.5 19.500a5 5 0 0 1 5-5v5" />
      )}
    </svg>
  );
}
