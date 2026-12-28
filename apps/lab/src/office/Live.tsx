import { memo, useMemo, useState } from "react";
import type { Agent, Approval, LabState, ThreadMilestone } from "@r2-t3/shared";
import type { Link } from "../useLab.ts";
import "./live.css";

type Follow = (agentId: string) => void;
type LiveProps = { lab: { state: LabState; link: Link }; sample?: boolean; onFollow?: Follow };

interface Thread {
  agent: Agent;
  pending: Approval[];
  events: ThreadMilestone[];
}

const STATUS: Record<Agent["status"], string> = {
  waiting: "Needs input",
  blocked: "Blocked",
  working: "Working",
  idle: "Idle",
  paused: "Paused",
  talking: "Talking",
  "taken-over": "Taken over",
};

const PROVIDER: Partial<Record<Agent["modelFamily"], string>> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  xai: "xAI",
};

function needsAttention({ agent, pending }: Thread) {
  return pending.length > 0 || agent.status === "waiting" || agent.status === "blocked" ||
    (!agent.threadId && agent.status === "paused");
}

function timestamp(at: string) {
  return Date.parse(at) || 0;
}

function reference(id: string) {
  const match = /^t3-(thread|workflow)_[a-f0-9]{26}([a-f0-9]{6})$/i.exec(id);
  if (!match) return undefined;
  return `${match[1] === "thread" ? "Thread" : "Workflow"} ${match[2]!.toUpperCase()}`;
}

function readThreads(state: LabState) {
  const threads: Thread[] = state.agents
    .filter((agent) => agent.kind === "t3-thread")
    .map((agent) => ({ agent, pending: [], events: [] }));
  const byId = new Map(threads.map((thread) => [thread.agent.id, thread]));
  for (const request of state.approvals) {
    if (request.status === "pending" && request.agentId !== "redacted") byId.get(request.agentId)?.pending.push(request);
  }

  // Events can arrive out of order, and a workflow can have no parent thread.
  const events = [...state.milestones].sort((a, b) => timestamp(b.at) - timestamp(a.at));
  const byRef = new Map(threads.map((thread) => [thread.agent.threadId ?? thread.agent.id, thread]));
  const activity = events.map((event) => {
    const ref = event.threadId ?? event.workflowRunId;
    const visibleRef = ref && ref !== "redacted" ? ref : undefined;
    const thread = visibleRef ? byRef.get(visibleRef) : undefined;
    thread?.events.push(event);
    return { event, label: thread?.agent.name ?? (visibleRef && reference(visibleRef)) };
  });
  threads.sort((a, b) =>
    Number(needsAttention(b)) - Number(needsAttention(a)) || timestamp(b.agent.updatedAt) - timestamp(a.agent.updatedAt),
  );
  return { threads, activity };
}

const clock = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Time({ at }: { at: string }) {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return <span>Time unknown</span>;
  return <time dateTime={at} title={date.toLocaleString()}>{clock.format(date)}</time>;
}

function Notice({ lab, threads, sample }: LiveProps & { threads: Thread[] }) {
  const stale = !sample && (lab.link !== "live" || lab.state.mode === "t3-degraded");
  const working = threads.filter((thread) => !needsAttention(thread) && thread.agent.status === "working").length;
  return (
    <p className="live-notice" data-stale={stale} role="status">
      {stale ? "Updates interrupted. This view may be out of date." : (
        <>
          {threads.length > 0 && <span>{working} working · {threads.length} total</span>}
          <span>{sample ? "Sample data · Read only" : "Respond in T3 Code."}</span>
        </>
      )}
      {!sample && lab.state.historyGapAt ? (
        <span className="history-gap">
          T3 couldn’t replay every event on <Time at={lab.state.historyGapAt} />. Verify older requests in T3 Code.
        </span>
      ) : null}
    </p>
  );
}

function EmptyActivity({ lab, sample }: LiveProps) {
  if (sample) {
    return (
      <div className="live-empty">
        <h2>No sample activity</h2>
        <p>This preview uses sample data. No T3 account is connected.</p>
      </div>
    );
  }
  const connected = lab.link === "live" && lab.state.mode === "t3-live";
  return (
    <div className="live-empty">
      <svg width="68" height="56" viewBox="0 0 68 56" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="6" y="5" width="56" height="42" rx="8" fill="var(--card)" stroke="var(--line)" />
        <path d="M14 27h10l5-11 9 21 5-10h10" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="53" cy="27" r="4" fill={connected ? "var(--good)" : "var(--quiet)"} stroke="var(--card)" />
      </svg>
      <h2>{connected ? "Connected to T3 Code" : "Waiting for T3 Code"}</h2>
      <p>{connected
        ? "Start a thread in T3 Code. Its status and requests for input will appear here."
        : "Check that T3 Code is running and that R2-T3 has read access. We’ll keep trying."}</p>
    </div>
  );
}

function EventLine({ event, label }: { event: ThreadMilestone; label?: string }) {
  return (
    <li>
      <div className="live-line">
        <strong dir="auto">{event.title}</strong>
        <Time at={event.at} />
      </div>
      {label ? <bdi>{label}</bdi> : null}
      {event.detail && event.source !== "thread.needs_input" && event.source !== "workflow.needs_input" && event.source !== "thread.guest_request"
        ? <p dir="auto">{event.detail}</p> : null}
    </li>
  );
}

function statusLabel({ agent, pending }: Thread) {
  if (!agent.threadId && agent.status === "paused" && pending.length) return "Paused · Needs input";
  if (pending.length) return agent.threadId ? "Awaiting approval" : "Needs input";
  return STATUS[agent.status];
}

function ThreadLabel({ thread }: { thread: Thread }) {
  const { agent } = thread;
  const provider = PROVIDER[agent.modelFamily];
  return (
    <>
      <span className="live-line">
        <strong dir="auto">{agent.name}</strong>
        <Time at={agent.updatedAt} />
      </span>
      <span className="live-meta">
        <span className="live-status" data-attention={needsAttention(thread)} data-status={agent.status}>
          {statusLabel(thread)}
        </span>
        {provider ? <span>{provider}</span> : null}
      </span>
    </>
  );
}

function ThreadContext({ thread }: { thread: Thread }) {
  const first = thread.pending[0];
  return (
    <span className="thread-context" dir="auto">
      {thread.pending.length > 1 && <span>{thread.pending.length} requests. </span>}
      {first ? first.detail || first.title : thread.agent.task}
    </span>
  );
}

function ThreadRow({ thread, showContext = false, onFollow }: { thread: Thread; showContext?: boolean; onFollow?: Follow }) {
  return (
    <li>
      <details>
        <summary>
          <ThreadLabel thread={thread} />
          {showContext && <ThreadContext thread={thread} />}
        </summary>
        {!showContext && <ThreadContext thread={thread} />}
        {onFollow && (
          <button type="button" className="follow-thread" onClick={() => onFollow(thread.agent.id)}>
            Watch in The Office <span aria-hidden="true">→</span>
          </button>
        )}
        {thread.events.length ? (
          <ol className="live-events" aria-label="Recent events">
            {thread.events.map((event) => <EventLine key={event.id} event={event} />)}
          </ol>
        ) : showContext ? (
          <p>No recent events for this {thread.agent.threadId ? "thread" : "workflow"}.</p>
        ) : null}
      </details>
    </li>
  );
}

export const Activity = memo(function Activity({ lab, sample, onFollow }: LiveProps) {
  const { threads, activity } = useMemo(() => readThreads(lab.state), [lab.state]);
  const attention = threads.filter(needsAttention);
  // A new connection starts at the current cursor. Show the snapshot until the first event arrives.
  const recent = activity.length ? [] : threads.slice(attention.length, attention.length + 5);
  if (!activity.length && !threads.length && !lab.state.historyGapAt) {
    return (
      <div className="live-view" role="region" aria-label="T3 activity" tabIndex={0}>
        <EmptyActivity lab={lab} sample={sample} />
      </div>
    );
  }
  return (
    <div className="live-view" role="region" aria-label="T3 activity" tabIndex={0}>
      <div className="live-content">
        <Notice lab={lab} threads={threads} sample={sample} />
        <h2>Needs attention <span>{attention.length}</span></h2>
        {attention.length ? (
          <ol className="live-list needs-attention">
            {attention.map((thread) => <ThreadRow key={thread.agent.id} thread={thread} onFollow={onFollow} showContext />)}
          </ol>
        ) : (
          <p>No requests or blockers in the current snapshot.</p>
        )}
        <h2>{recent.length ? "Latest thread updates" : "Recent activity"}</h2>
        {activity.length || recent.length ? (
          <ol className="live-list">
            {activity.map(({ event, label }) => <EventLine key={event.id} event={event} label={label} />)}
            {recent.map((thread) => <ThreadRow key={thread.agent.id} thread={thread} onFollow={onFollow} />)}
          </ol>
        ) : (
          <p>New thread and workflow events will appear here.</p>
        )}
      </div>
    </div>
  );
});

const PAGE_SIZE = 30;

export const Threads = memo(function Threads({ lab, sample, onFollow }: LiveProps) {
  const { threads } = useMemo(() => readThreads(lab.state), [lab.state]);
  const [search, setSearch] = useState("");
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const query = search.trim().toLowerCase();
  const filtered = !!query || attentionOnly;
  const results = threads.filter((thread) => {
    if (attentionOnly && !needsAttention(thread)) return false;
    const { agent } = thread;
    return !query || [agent.name, agent.id, agent.task, PROVIDER[agent.modelFamily], statusLabel(thread)]
      .some((value) => value?.toLowerCase().includes(query));
  });

  return (
    <div className="live-view" role="region" aria-label="T3 threads" tabIndex={0}>
      <div className="live-content">
        <Notice lab={lab} threads={threads} sample={sample} />
        <h2>
          Threads and workflows{" "}
          <span aria-live="polite" aria-atomic="true">
            {filtered ? `${results.length} of ${threads.length}` : threads.length}
          </span>
        </h2>
        {threads.length ? (
          <div className="live-filters">
            <input
              type="search"
              aria-label="Search threads and workflows"
              placeholder="Name, provider or status"
              value={search}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
              }}
              onChange={(event) => {
                setSearch(event.target.value);
                setLimit(PAGE_SIZE);
              }}
            />
            <label>
              <input
                type="checkbox"
                checked={attentionOnly}
                onChange={(event) => {
                  setAttentionOnly(event.target.checked);
                  setLimit(PAGE_SIZE);
                }}
              />
              Needs attention only
            </label>
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setAttentionOnly(false);
                  setLimit(PAGE_SIZE);
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : null}
        {results.length ? (
          <ol className="live-list">
            {results.slice(0, limit).map((thread) => <ThreadRow key={thread.agent.id} thread={thread} onFollow={onFollow} />)}
          </ol>
        ) : (
          <p role="status">{threads.length ? "No matching threads or workflows." : sample ? "No sample threads." : "No threads received yet."}</p>
        )}
        {results.length > limit ? (
          <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)}>
            Show more ({results.length - limit} remaining)
          </button>
        ) : null}
      </div>
    </div>
  );
});
