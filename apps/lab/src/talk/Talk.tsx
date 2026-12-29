import { ResearchPulse } from "../ResearchPulse.tsx";
import { BotDock } from "./BotDock.tsx";
import { Fragment, memo, useCallback, useId, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BotFigure } from "../BotFigure.tsx";
import { PROFILES, type BotId } from "../bots.ts";
import type { BotApproval, Lab } from "../useLab.ts";
import type { Assignment } from "../office/projects.ts";
import { Equipment } from "../office/Equipment.tsx";
import { Composer } from "./Composer.tsx";
import { Observatory } from "./Observatory.tsx";
import { describe, storyboard } from "../cinema/story.ts";
import { quickWriter, type Writer } from "../flow/brief.ts";
import { filmDraft } from "./projector.ts";
import { SummonStage, usePerformers, type Performer } from "./SummonStage.tsx";
import { approvalLine, type Conversation, type Entry } from "./useConversation.ts";
import { useDraft } from "./useDraft.ts";
import { NO_EDITS, ordersFor, passedOn, sketch, toggled, type Board, type Edits } from "./whiteboard.ts";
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

function welcomeLine(called: BotId[], about: BotId | null, forFlow = false): string | undefined {
  if (forFlow) return "Set the scene";
  if (called.length === 1) return PROFILES[called[0]!].name + " is here";
  if (called.length > 1) return "The crew is here";
  if (about) return "About " + PROFILES[about].name;
}

export function Talk({ lab, conversation, active, onVisit, writing, onSent, onDevelop, onFilm, resumeFlow, filmWriter }: {
  active: boolean; lab: Lab; conversation: Conversation; onVisit: Visit; writing: boolean; onSent: () => void;
  onDevelop?: (idea: string) => void;
  onFilm?: (idea: string) => void;
  resumeFlow?: boolean;
  filmWriter: Writer | null;
}) {
  const { about, setAbout, send } = conversation;
  const format = useId();
  const draft = useDraft(active);
  const { text, type, field } = draft;
  const film = filmDraft(text, !!onDevelop);
  const withQwen = film && quickWriter(filmWriter, film.idea);
  useLayoutEffect(() => {
    if (active && writing) field.current?.focus();
  }, [active, field, writing]);
  const tryExample = useCallback((example: string) => {
    type(example);
    field.current?.focus();
  }, [type, field]);

  const [editing, setEditing] = useState<{ revision: string; edits: Edits } | "review" | null>(null);
  const revision = JSON.stringify([text, about]);
  const changed = editing !== null && editing !== "review" && editing.revision !== revision;
  const review = changed || editing === "review";
  const edits = editing && editing !== "review" && !changed ? editing.edits : NO_EDITS;
  const [dismissed, setDismissed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const board = useMemo(() => sketch(text, about, edits), [text, about, edits]);
  const called = film?.addressed ? [] : board?.called ?? [];
  const hiddenPlan = dismissed && board?.kind === "plan" && !film?.addressed;
  const open = board?.kind === "plan" && !dismissed && !film?.addressed;
  const jobs = open ? board.jobs.filter((job) => job.on) : [];
  const connected = lab.mode === "simulator" && lab.link !== "reconnecting";
  const canSend = film?.addressed
    ? !film.hint && !draft.speech.listening
    : connected && !review && !hiddenPlan && !draft.speech.listening && (!open || jobs.length > 0);
  const { performers, leave } = usePerformers(called);

  // A late voice correction cannot inherit an override, even if the old text returns.
  useLayoutEffect(() => {
    if (!text.trim()) {
      setEditing(null);
      setDismissed(false);
    } else if (changed) {
      setEditing("review");
      setDismissed(false);
      setCollapsed(false);
    }
  }, [changed, text]);

  // The last drawing stays up while the board folds away.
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

  function visitProjector() {
    if (!onDevelop || !film || film.hint || draft.speech.listening) return;
    field.current?.blur();
    onDevelop(film.idea);
  }

  const submit = (how: "send" | "fire") => {
    if (!canSend) return;
    // An explicit “Flow,” address belongs to the projector, even on Return.
    // Keep the original words in Talk and leave the project queue alone.
    if (film?.addressed) {
      if (how === "send") visitProjector();
      return;
    }
    if (!board) return;
    const orders = open ? ordersFor(board) : [];
    const firm = orders.length > 0;
    const going = firm ? orders.map((order) => order.bot) : [];
    leave(
      [...new Set([...called, ...going])].map((bot): Performer => {
        if (board.kind === "call") return { bot, phase: "here", cue: "Go ahead." };
        return { bot, phase: "away", cue: firm ? (going.includes(bot) ? "On my way!" : null) : "See you there." };
      }),
    );
    send(text, draft.channel(), orders.length > 0 ? { orders, firm } : undefined);
    onSent();
    draft.clear();
    // The button that had focus is folding away. On a touch screen, focusing the field would bring up the keyboard.
    if (how === "fire" && window.matchMedia("(hover: hover)").matches) draft.field.current?.focus();
  };

  return (
    <div className="talk" data-board={open} data-listening={draft.speech.listening} data-called={performers.map(({ bot }) => bot).join(" ")}>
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
                onToggle={(key) => setEditing({ revision, edits: toggled(edits, key) })}
                onPass={(job) => setEditing({ revision, edits: passedOn(edits, job) })}
                reviewing={review}
                onFire={canSend && open ? () => submit("fire") : undefined}
              />
            </div>
          ) : null}
        </div>
      </div>
      {hiddenPlan && !review && (
        <div className="assignment-review">
          <span role="status">The draft is tucked away. Nothing sent.</span>
          <button type="button" onClick={() => setDismissed(false)}>Review draft</button>
        </div>
      )}
      {review && !film?.addressed && (
        <div className="assignment-review">
          <span role="status">Assignment changed. Review again before sending.</span>
          <button type="button" disabled={draft.speech.listening} onClick={() => setEditing(null)}>
            {open ? "I’ve reviewed it" : "Clear old edits"}
          </button>
        </div>
      )}
      <Stream
        lab={lab}
        entries={conversation.entries}
        thinking={conversation.thinking}
        approvals={lab.approvals}
        onResolve={connected ? conversation.resolve : undefined}
        onVisit={onVisit}
        tuned={called.at(-1) ?? jobs.at(-1)?.bots[0] ?? about ?? undefined}
        greeting={welcomeLine(called, about, film?.addressed)}
        onExample={!about && !text && !draft.speech.listening ? tryExample : undefined}
      />
      {active && !text && !draft.speech.listening && <BotDock />}
      <SummonStage performers={performers} />
      {writing && !text && (
        <p className="prompt-hint" role="status">Try “Grow a tiny garden” or “Launch a rocket”. For a video prompt, start with “Flow,” and describe a scene.</p>
      )}
      {film?.hint && <p className="prompt-hint" role="status">{film.hint}</p>}
      {onDevelop && film && !film.hint && !draft.speech.listening && <div className="film-choices">
        {onFilm && !resumeFlow && <button type="button" className="offer-flow" aria-label="Make film" aria-describedby={format} onClick={() => {
          field.current?.blur();
          onFilm(film.idea);
        }}>
          <Equipment machine="projector" /><span>Make film<small id={format}>{describe(storyboard({
            source: { idea: film.idea, style: "auto", aspect: "9:16" }, text: film.idea, writer: null,
          }))} · {withQwen ? "Workspace Qwen" : "On device"}</small></span>
        </button>}
        <button type="button" className="offer-flow" aria-haspopup="dialog"
          aria-description={resumeFlow ? "Your new idea stays in Talk." : undefined} onClick={visitProjector}>
          {resumeFlow ? "Return to current Flow draft" : __R2_FLOW__.render ? "Open Gemini projector…" : "Shape a video prompt in Flow"}
        </button>
      </div>}
      <Composer canSend={canSend} toFlow={film?.addressed} active={active} draft={draft} about={about}
        onClearAbout={() => setAbout(null)} onSend={() => submit("send")} />
    </div>
  );
}

/** The messages. Kept apart from the field so that typing never redraws them. */
const Stream = memo(function Stream({
  lab,
  entries,
  thinking,
  approvals,
  onResolve,
  onVisit,
  tuned,
  greeting,
  onExample,
}: {
  lab: Lab;
  entries: Entry[];
  thinking: boolean;
  approvals: BotApproval[];
  onResolve?: Conversation["resolve"];
  tuned?: BotId;
  greeting?: string;
  onVisit: Visit;
  onExample?: (example: string) => void;
}) {
  const stream = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);
  const count = entries.length + (thinking ? 1 : 0);
  const last = entries.at(-1);
  const lastIsMine = last?.from === "you";
  const speaker = lastIsMine ? last.to : last?.from === "r2" ? last.watch?.at(-1)?.bot : last?.bot;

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
      data-thinking={thinking}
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
        <div className={count ? "relay" : "opener"}>
          <Observatory tuned={tuned ?? speaker} visit={onVisit} />
          {!count && <Welcome greeting={greeting} onExample={onExample} />}
        </div>
        <ResearchPulse state={lab.state} link={lab.link} />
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

function Welcome({ greeting, onExample }: { greeting?: string; onExample?: (example: string) => void }) {
  return (
    <>
      <h2>{greeting ?? "Talk to the crew"}</h2>
      {greeting ? <p>Type a request or tap the mic.</p> : (
        <p>
          {onExample ? (
            <button type="button" className="try-summon" onClick={() => onExample("Hey Muse, ")}>
              Try <span>“Hey Muse”</span> to call Muse over.
            </button>
          ) : "Say “Hey Muse” to call Muse over."}
          <br />Tap a teammate to visit the office.
        </p>
      )}
      {onExample ? (
        <div className="examples" role="group" aria-label="Try a draft">
          {EXAMPLES.map((example, index) => (
            <button type="button" key={example} onClick={() => onExample(example)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path d={index ? "M4 17v3h3L21 6l-3-3ZM14 7l3 3M12 20h9" : "M3 10v4m4-8v12m5-16v20m5-15v10m4-7v4"}
                  strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {example}
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden="true">
                <path d="M14 4 4 14m0-9v9h9" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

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
        <span className="speaker">You{entry.to ? " to " + PROFILES[entry.to].name : ""}</span>
        <p dir="auto">{entry.text}</p>
      </li>
    );
  }
  if (entry.from === "r2") {
    return (
      <li className="message r2">
        <span className="speaker">R2-T3</span>
        {entry.roster ? (
          <div className="status-report">
            {entry.roster.map(({ bot, label }) => (
              <button type="button" key={bot} onClick={() => onVisit(bot)}>
                <BotFigure bot={bot} /><span><strong>{PROFILES[bot].name}</strong>{label}</span>
              </button>
            ))}
          </div>
        ) : <p dir="auto">{entry.text}</p>}
        {entry.watch && (
          <button className="watch-team" type="button" onClick={() => onVisit(null, entry.watch)}>
            <span aria-hidden="true">
              {[...new Set(entry.watch.map(({ bot }) => bot))].map((bot) => <BotFigure bot={bot} key={bot} />)}
            </span>
            Watch in The Office <span aria-hidden="true">→</span>
          </button>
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
