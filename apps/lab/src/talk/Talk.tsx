import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { BOT_IDS, PROFILES, type BotId } from "../bots.ts";
import type { BotApproval, Lab } from "../useLab.ts";
import { illustration, type Assignment } from "../office/projects.ts";
import { Equipment } from "../office/Equipment.tsx";
import { IDEA_LIMIT } from "../flow/brief.ts";
import { Composer } from "./Composer.tsx";
import { SummonStage, usePerformers, type Performer } from "./SummonStage.tsx";
import { approvalLine, type Conversation, type Entry } from "./useConversation.ts";
import { useDraft } from "./useDraft.ts";
import { NO_EDITS, ordersFor, passedOn, sketch, toggled, type Board } from "./whiteboard.ts";
import { Whiteboard } from "./Whiteboard.tsx";
import "./talk.css";

/** Show the time again only after a pause this long. */
const QUIET_MS = 10 * 60_000;
const EXAMPLES = ["What’s everyone working on?", "Dot, plan the next release"];

const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const OUTCOMES: Partial<Record<BotApproval["status"], string>> = {
  approved: "Approved",
  denied: "Denied",
  expired: "Expired",
  cancelled: "Cancelled",
};

/** As long as the fold in whiteboard.css. */
const FOLD_MS = 340;

type Visit = (bot: BotId | null, orders?: Assignment[]) => void;

export function Talk({ lab, conversation, active, onVisit, writing, onSent, onDevelop, resumeFlow }: {
  active: boolean; lab: Lab; conversation: Conversation; onVisit: Visit; writing: boolean; onSent: () => void;
  onDevelop?: (idea: string) => void;
  resumeFlow?: boolean;
}) {
  const { about, setAbout, send } = conversation;
  const draft = useDraft(active);
  const { text, type, field } = draft;
  const idea = text.replace(/^\s*(?:hey,?\s+)?(?:google\s+)?flow\s*[:,]\s*/i, "").trim();
  const film = idea && idea.length <= IDEA_LIMIT && (idea !== text.trim() || illustration(text) === "film");
  useLayoutEffect(() => {
    if (active && writing) field.current?.focus();
  }, [active, field, writing]);
  const tryExample = useCallback((example: string) => {
    type(example);
    field.current?.focus();
  }, [type, field]);

  const [edits, setEdits] = useState(NO_EDITS);
  const [dismissed, setDismissed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const board = useMemo(() => sketch(text, about, edits), [text, about, edits]);
  const called = board?.called ?? [];
  const allOff = !dismissed && board?.kind === "plan" && !board.jobs.some((job) => job.on);
  const connected = lab.link !== "reconnecting";
  const canSend = connected && !allOff;
  const { performers, leave } = usePerformers(called);

  // An empty field starts a clean board.
  const blank = board === null;
  useEffect(() => {
    if (!blank) return;
    setEdits(NO_EDITS);
    setDismissed(false);
  }, [blank]);

  // The last drawing stays up while the board folds away.
  const open = board?.kind === "plan" && !dismissed;
  const lastBoard = useRef<Board | null>(null);
  if (open) lastBoard.current = board;
  const [folding, setFolding] = useState(false);
  useEffect(() => {
    if (open) {
      setFolding(true);
      return;
    }
    const timer = window.setTimeout(() => setFolding(false), FOLD_MS);
    return () => window.clearTimeout(timer);
  }, [open]);
  const shown = open ? board : folding ? lastBoard.current : null;

  const submit = (how: "send" | "fire") => {
    if (!board || !canSend) return;
    const orders = dismissed ? [] : ordersFor(board);
    const edited = !board.goalOn || !board.outcomeOn || board.jobs.some((job) => !job.on || edits.owner.has(job.key));
    const firm = orders.length > 0 && (how === "fire" || edited || (board.firm && !board.mixed));
    const going = firm ? orders.map((order) => order.bot) : [];
    leave(
      [...new Set([...called, ...going])].map((bot): Performer => {
        if (board.kind === "call") return { bot, phase: "here", cue: "Go ahead." };
        return { bot, phase: "away", cue: firm ? (going.includes(bot) ? "On my way!" : null) : "See you there." };
      }),
    );
    send(text, draft.channel(), orders.length > 0 ? { orders, firm } : undefined);
    onSent();
    // Firing keeps the microphone on, so the next order can follow in the same breath.
    draft.clear(how === "fire");
    // The button that had focus is folding away. On a touch screen, focusing the field would bring up the keyboard.
    if (how === "fire" && window.matchMedia("(hover: hover)").matches) draft.field.current?.focus();
  };

  return (
    <div className="talk" data-board={open}>
      <div className="board-slot" data-open={open} inert={!open}>
        <div className="board-fold">
          {shown ? (
            <div className="board-margin">
              <Whiteboard
                board={shown}
                collapsed={collapsed}
                onCollapse={() => setCollapsed((value) => !value)}
                onDismiss={() => {
                  setDismissed(true);
                  if (window.matchMedia("(hover: hover)").matches) draft.field.current?.focus();
                }}
                onToggle={(key) => setEdits((all) => toggled(all, key))}
                onPass={(job) => setEdits((all) => passedOn(all, job))}
                onFire={connected ? () => submit("fire") : undefined}
              />
            </div>
          ) : null}
        </div>
      </div>
      <Stream
        entries={conversation.entries}
        thinking={conversation.thinking}
        approvals={lab.approvals}
        onResolve={connected ? conversation.resolve : undefined}
        onVisit={onVisit}
        onExample={!about && !text && !draft.speech.listening ? tryExample : undefined}
      />
      <SummonStage performers={performers} />
      {writing && !text && (
        <p className="prompt-hint" role="status">Try “Grow a tiny garden” or “Launch a rocket”. For a video prompt, start with “Flow,” and describe a scene.</p>
      )}
      {onDevelop && film && <button type="button" className="offer-flow" aria-haspopup="dialog"
        onClick={() => { field.current?.blur(); onDevelop(idea); }}>
        <Equipment machine="projector" />{resumeFlow ? "Return to current Flow draft" : "Shape a video prompt in Flow"}
      </button>}
      <Composer canSend={canSend} active={active} draft={draft} about={about} onClearAbout={() => setAbout(null)} onSend={() => submit("send")} />
    </div>
  );
}

/** The messages. Kept apart from the field so that typing never redraws them. */
const Stream = memo(function Stream({
  entries,
  thinking,
  approvals,
  onResolve,
  onVisit,
  onExample,
}: {
  entries: Entry[];
  thinking: boolean;
  approvals: BotApproval[];
  onResolve?: Conversation["resolve"];
  onVisit: Visit;
  onExample?: (example: string) => void;
}) {
  const stream = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);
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
        {!entries.length && !thinking ? (
        <div className="opener">
          <div className="lineup" role="group" aria-label="Visit a teammate">
            {BOT_IDS.map((bot) => (
              <button key={bot} type="button" onClick={() => onVisit(bot)} aria-label={`Visit ${PROFILES[bot].name} in The Office`}>
                <BotFigure bot={bot} />
                {PROFILES[bot].name}
              </button>
            ))}
          </div>
          <p>What should we work on?</p>
          <span>Ask about the simulated team or give them a task.</span>
          {onExample ? (
            <div className="examples" role="group" aria-label="Try a draft">
              {EXAMPLES.map((example) => (
                <button type="button" key={example} onClick={() => onExample(example)}>
                  {example}
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden="true">
                    <path d="M14 4 4 14m0-9v9h9" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        ) : null}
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
                  <Message entry={entry} approvals={approvals} onResolve={onResolve} onVisit={onVisit} />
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
  );
});

function Message({
  entry,
  approvals,
  onResolve,
  onVisit,
}: {
  entry: Entry;
  approvals: BotApproval[];
  onResolve?: Conversation["resolve"];
  onVisit: Visit;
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
        {entry.roster ? (
          <div className="status-report">
            {entry.roster.map(({ bot, label }) => (
              <button type="button" key={bot} onClick={() => onVisit(bot)}>
                <BotFigure bot={bot} /><span><strong>{PROFILES[bot].name}</strong>{label}</span>
              </button>
            ))}
          </div>
        ) : <p>{entry.text}</p>}
        {entry.watch && (
          <button className="watch-team" type="button" onClick={() => onVisit(null, entry.watch)}>Watch in The Office <span aria-hidden="true">→</span></button>
        )}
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

  const approval = approvals.find((item) => item.id === entry.approvalId && item.requestedAt === entry.requestedAt);
  const open = approval?.status === "pending";
  return (
    <li className="message bot" data-bot={entry.bot}>
      <BotFigure bot={entry.bot} />
      <div>
        <strong>{approvalLine(entry.bot, entry.title)}</strong>
        <p>{entry.detail}</p>
        {open ? (
          <div className="verdict">
            <button type="button" className="solid" disabled={!onResolve} onClick={() => void onResolve?.(entry.approvalId, "approve")}>
              Approve
            </button>
            <button type="button" disabled={!onResolve} onClick={() => void onResolve?.(entry.approvalId, "deny")}>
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
