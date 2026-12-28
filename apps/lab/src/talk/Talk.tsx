import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { BOT_IDS, PROFILES } from "../bots.ts";
import type { BotApproval, Lab } from "../useLab.ts";
import { Composer } from "./Composer.tsx";
import { approvalLine, type Conversation, type Entry } from "./useConversation.ts";
import "./talk.css";

/** Show the time again only after a pause this long. */
const QUIET_MS = 10 * 60_000;

const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const OUTCOMES: Partial<Record<BotApproval["status"], string>> = {
  approved: "Approved",
  denied: "Denied",
  expired: "Expired",
  cancelled: "Cancelled",
};

export function Talk({ lab, conversation, active }: { active: boolean; lab: Lab; conversation: Conversation }) {
  const stream = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);
  const { entries, thinking } = conversation;
  const count = entries.length + (thinking ? 1 : 0);
  const lastIsMine = entries.at(-1)?.from === "you";

  // Follow the conversation, unless the reader has scrolled up to look at something.
  useEffect(() => {
    const element = stream.current;
    if (!element || (!pinned.current && !lastIsMine)) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ top: element.scrollHeight, behavior: calm ? "auto" : "smooth" });
  }, [count, lastIsMine]);

  // Coming back to this tab, or opening the keyboard, should land on the newest message.
  useLayoutEffect(() => {
    const element = stream.current!;
    const observer = new ResizeObserver(() => {
      if (pinned.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="talk">
      <div
        className="stream"
        ref={stream}
        tabIndex={0}
        role="region"
        aria-label="Conversation"
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          // Our own smooth scroll only ever moves down, so moving up is always the reader.
          if (scrollHeight - scrollTop - clientHeight < 80) pinned.current = true;
          else if (scrollTop < lastTop.current) pinned.current = false;
          lastTop.current = scrollTop;
        }}
      >
        <div className="measure">
          <div className="opener">
            <div className="lineup" aria-hidden="true">
              {BOT_IDS.map((bot) => (
                <BotFigure key={bot} bot={bot} />
              ))}
            </div>
            <p>Hi, I’m R2-T3. Ask what the team’s working on or tell me what you need.</p>
          </div>
          <div role="log" aria-label="Messages">
            <ol className="messages">
              {entries.map((entry, index) => {
                const previous = entries[index - 1];
                const quiet = previous && entry.at - previous.at > QUIET_MS;
                return (
                  <Fragment key={entry.id}>
                    {quiet ? (
                      <li className="time">
                        <time dateTime={new Date(entry.at).toISOString()}>{clock.format(entry.at)}</time>
                      </li>
                    ) : null}
                    <Message entry={entry} approvals={lab.approvals} onResolve={conversation.resolve} />
                  </Fragment>
                );
              })}
              {thinking ? (
                <li className="message r2 thinking">
                  <span className="visually-hidden">R2-T3 is thinking</span>
                  <i />
                  <i />
                  <i />
                </li>
              ) : null}
            </ol>
          </div>
        </div>
      </div>
      <Composer active={active} about={conversation.about} onClearAbout={() => conversation.setAbout(null)} onSend={conversation.send} />
    </div>
  );
}

function Message({
  entry,
  approvals,
  onResolve,
}: {
  entry: Entry;
  approvals: BotApproval[];
  onResolve: Conversation["resolve"];
}) {
  if (entry.from === "you") {
    return (
      <li className="message you">
        <span className="visually-hidden">You said: </span>
        {entry.to ? <span className="to">To {PROFILES[entry.to].name}</span> : null}
        <p>{entry.text}</p>
      </li>
    );
  }
  if (entry.from === "r2") {
    return (
      <li className="message r2">
        <span className="visually-hidden">R2-T3: </span>
        <p>{entry.text}</p>
      </li>
    );
  }
  if (entry.from === "bot") {
    return (
      <li className="message bot" data-bot={entry.bot}>
        <BotFigure bot={entry.bot} />
        <div>
          <strong>{PROFILES[entry.bot].name}</strong>
          <p>{entry.text}</p>
        </div>
      </li>
    );
  }

  const approval = approvals.find((item) => item.id === entry.approvalId);
  const open = approval?.status === "pending";
  return (
    <li className="message bot" data-bot={entry.bot}>
      <BotFigure bot={entry.bot} />
      <div>
        <strong>{approvalLine(entry.bot, entry.title)}</strong>
        <p>{entry.detail}</p>
        {open ? (
          <div className="verdict">
            <button type="button" className="solid" onClick={() => void onResolve(entry.approvalId, "approve")}>
              Approve
            </button>
            <button type="button" onClick={() => void onResolve(entry.approvalId, "deny")}>
              Deny
            </button>
          </div>
        ) : (
          <p className="outcome">{(approval && OUTCOMES[approval.status]) ?? "No longer needed"}</p>
        )}
      </div>
    </li>
  );
}
