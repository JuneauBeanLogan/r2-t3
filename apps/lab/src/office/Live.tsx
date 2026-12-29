import { ResearchPulse } from "../ResearchPulse.tsx";
import { analyzeOps } from "@r2-t3/shared";
import { FleetInsights, OpsEfficiency } from "./FleetInsights.tsx";
import { CopyReference, journalWarnings, Triage } from "./Triage.tsx";
import { sourceName } from "./environment.ts";
import { memo, useMemo, useState } from "react";
import type { Agent, Approval, LabState, ThreadMilestone } from "@r2-t3/shared";
import type { Link } from "../useLab.ts";
import { selectedModel } from "./model.ts";
import { Orbits, type Signal } from "./Orbits.tsx";
import "./live.css";

type Follow = (agentId: string) => void;
type LiveProps = { lab: { state: LabState; link: Link }; sample?: boolean; onFollow?: Follow };

interface Thread {
  agent: Agent;
  pending: Approval[];
  events: ThreadMilestone[];
  copyId?: string;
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

function needsInput(agent: Agent, pending: boolean) {
  return pending || agent.status === "waiting" || agent.status === "blocked" ||
    (!agent.threadId && agent.status === "paused");
}

function needsAttention({ agent, pending }: Thread) {
  return needsInput(agent, pending.length > 0);
}

function isPending(request: Approval) {
  return request.status === "pending" && request.agentId !== "redacted";
}

// The overview, compass and office must agree, even when a request
// is pending on a thread that still reports itself as working.
function signal(agent: Agent, pending: boolean): Signal {
  if (pending) return "request";
  if (agent.status === "blocked") return "blocked";
  if (needsInput(agent, false)) return "request";
  return agent.status === "working" ? "working" : "quiet";
}

export function threadCounts(state: LabState) {
  const pending = new Set(state.approvals.filter(isPending).map((request) => request.agentId));
  const counts = { request: 0, blocked: 0, working: 0, quiet: 0 };
  for (const agent of state.agents) {
    if (agent.kind === "t3-thread") counts[signal(agent, pending.has(agent.id))]++;
  }
  return counts;
}

export function attentionCount(state: LabState) {
  const { request, blocked } = threadCounts(state);
  return request + blocked;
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
    .map((agent) => ({
      agent: { ...agent, name: sourceName(state, agent.environmentId, agent.name)! },
      pending: [], events: [],
      copyId: state.mode !== "simulator" && agent.threadId === agent.id ? agent.id : undefined,
    }));
  const byId = new Map(threads.map((thread) => [thread.agent.id, thread]));
  for (const request of state.approvals) {
    if (isPending(request)) byId.get(request.agentId)?.pending.push(request);
  }

  // Events can arrive out of order, and a workflow can have no parent thread.
  const events = [...state.milestones].sort((a, b) => timestamp(b.at) - timestamp(a.at));
  const byRef = new Map(threads.map((thread) => [thread.agent.threadId ?? thread.agent.id, thread]));
  const activity = events.map((event) => {
    const ref = event.threadId ?? event.workflowRunId;
    const visibleRef = ref && ref !== "redacted" ? ref : undefined;
    const candidate = visibleRef ? byRef.get(visibleRef) : undefined;
    const thread = event.environmentId && candidate?.agent.environmentId !== event.environmentId
      ? undefined : candidate;
    thread?.events.push(event);
    return { event, thread, label: thread?.agent.name ?? sourceName(state, event.environmentId, visibleRef && reference(visibleRef)) };
  });
  threads.sort((a, b) =>
    Number(needsAttention(b)) - Number(needsAttention(a)) || timestamp(b.agent.updatedAt) - timestamp(a.agent.updatedAt),
  );
  return { threads, activity };
}

export function triageQueue(state: LabState, hostId?: string, only = false) {
  const { threads, activity } = readThreads(state);
  const hosts = state.environments ?? [];
  const selected = hosts.find(h => h.environmentId === hostId)?.environmentId;
  const unhealthy = new Set(hosts.filter(h => h.status !== "live").map(h => h.environmentId));
  const counts = new Map(hosts.map(h => [h.environmentId, Number(unhealthy.has(h.environmentId))]));
  for (const thread of threads) {
    const id = thread.agent.environmentId;
    if (id && needsAttention(thread)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const matches = (id?: string) => !selected || selected === id;
  const affected = (id?: string) => !!id && unhealthy.has(id);
  return {
    hosts, selected, counts, warnings: journalWarnings(state.journal),
    total: threads.length,
    threads: threads.filter(t => matches(t.agent.environmentId) &&
      (!only || needsAttention(t) || affected(t.agent.environmentId))),
    activity: activity.filter(({ event, thread }) => {
      const id = event.environmentId ?? thread?.agent.environmentId;
      return matches(id) && (!only || affected(id) || (thread && needsAttention(thread)) ||
        (event.source === "thread.run_settled" && event.title === "Thread turn failed"));
    }),
  };
}

function useQueue(lab: LiveProps["lab"], resetPage?: () => void) {
  const [host, setHost] = useState<string>();
  const [only, setOnly] = useState(false);
  const queue = useMemo(() => triageQueue(lab.state, host, only), [lab.state, host, only]);
  function select(id?: string) { setHost(id); resetPage?.(); }
  function toggle() { setOnly(value => !value); resetPage?.(); }
  function clear() { select(); setOnly(false); }
  const controls = <>
    {!!queue.hosts.length && <FleetInsights state={lab.state} disconnected={lab.link !== "live"} />}
    {!queue.hosts.length && lab.state.mode !== "simulator" && <OpsEfficiency telemetry={analyzeOps(lab.state)} />}
    {lab.state.mode !== "simulator" && <ResearchPulse state={lab.state} link={lab.link} />}
    <Triage hosts={queue.hosts} counts={queue.counts} selected={queue.selected}
      select={select} only={only} toggle={toggle} warnings={queue.warnings} disconnected={lab.link !== "live"} />
  </>;
  return { ...queue, controls, only, toggle, clear };
}

const clock = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Time({ at }: { at: string }) {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return <span>Time unknown</span>;
  return <time dateTime={at} title={date.toLocaleString()}>{clock.format(date)}</time>;
}

function threadSignal(thread: Thread): Signal {
  return signal(thread.agent, thread.pending.length > 0);
}

function Overview({ lab, sample, threads, total, filtered }: LiveProps & { threads: Thread[]; total?: number; filtered?: boolean }) {
  const stale = !sample && (lab.link !== "live" || lab.state.mode === "t3-degraded");
  const counts: Record<Signal, number> = { request: 0, blocked: 0, working: 0, quiet: 0 };
  for (const thread of threads) counts[threadSignal(thread)]++;
  const alerts = counts.request + counts.blocked;
  return (
    <>
      <header className="live-sky" data-stale={stale}>
        <div>
          <h2>
            {total === undefined ? "Activity" : (
              <>
                Threads<span className="visually-hidden"> and workflows</span>{" "}
                <span className="live-count" aria-live="polite" aria-atomic="true">
                  {filtered ? `${threads.length} of ${total}` : total}
                </span>
              </>
            )}
          </h2>
          <p className="live-notice" role="status">
            {stale ? "Updates interrupted. This view may be out of date." : (
              <>
                <span>
                  <span data-signal="working">{counts.working} working</span> · {" "}
                  <span data-signal={alerts ? "request" : "quiet"}>{alerts} {alerts === 1 ? "alert" : "alerts"}</span>
                </span>
                <span>{sample ? "Sample data · Read only" : "Respond in T3 Code."}</span>
              </>
            )}
          </p>
        </div>
        <Orbits counts={counts} />
      </header>
      {!sample && lab.state.historyGapAt && (
        <p className="history-gap" role="status">
          T3 couldn’t replay every event on <Time at={lab.state.historyGapAt} />. Verify older requests in T3 Code.
        </p>
      )}
    </>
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
      <Orbits counts={{ request: 0, blocked: 0, working: 0, quiet: 0 }} />
      <h2>{connected ? "Connected to T3 Code" : "Waiting for T3 Code"}</h2>
      <ResearchPulse state={lab.state} link={lab.link} />
      <p>{connected
        ? "Start a thread in T3 Code. Its status and requests for input will appear here."
        : "Check that T3 Code is running and that R2-T3 has read access. We’ll keep trying."}</p>
    </div>
  );
}

function EventLine({ event, label, compact }: { event: ThreadMilestone; label?: string; compact?: boolean }) {
  const request = event.source === "thread.needs_input" || event.source === "workflow.needs_input" || event.source === "thread.guest_request";
  return (
    <li className="event-line" data-signal={request ? "request" : "quiet"}>
      <span className="live-signal" aria-hidden="true" />
      <div className="live-line">
        <strong dir="auto">{event.title}</strong>
        <Time at={event.at} />
      </div>
      {label ? <bdi>{label}</bdi> : null}
      {!compact && event.detail && !request
        ? <p dir="auto">{event.detail}</p> : null}
    </li>
  );
}

export function ThreadTrail({ state, agent, status }: { state: LabState; agent: Agent; status: string }) {
  const events = useMemo(() => readThreads(state).threads
    .find((thread) => thread.agent.id === agent.id)?.events.slice(0, 3), [state, agent.id]);
  return (
    <>
      <div className="thread-state">
        <strong aria-live="polite">{status}</strong>
        {agent.updatedAt !== events?.[0]?.at && <Time at={agent.updatedAt} />}
      </div>
      {events?.length ? (
        <ol className="live-events" aria-label="Recent events">
          {events.map((event) => <EventLine key={event.id} event={event} compact />)}
        </ol>
      ) : null}
    </>
  );
}

function statusLabel({ agent, pending }: Thread) {
  if (!agent.threadId && agent.status === "paused" && pending.length) return "Paused · Needs input";
  if (pending.length) return agent.threadId ? "Awaiting approval" : "Needs input";
  return STATUS[agent.status];
}

function ThreadLabel({ thread }: { thread: Thread }) {
  const { agent } = thread;
  const model = selectedModel(agent);
  return (
    <>
      <span className="live-signal" aria-hidden="true" />
      <strong className="thread-name" dir="auto">{agent.name}</strong>
      <span className="live-meta">
        <span className="live-status">{statusLabel(thread)}</span>
        {!agent.threadId && <span>Workflow</span>}
        {model && <span>{model}</span>}
        <Time at={agent.updatedAt} />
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
    <li className="thread-line" data-signal={threadSignal(thread)}>
      <details>
        <summary>
          <ThreadLabel thread={thread} />
          {showContext && <ThreadContext thread={thread} />}
        </summary>
        {!showContext && <ThreadContext thread={thread} />}
        {thread.copyId && <CopyReference id={thread.copyId} />}
        {onFollow && (
          <button type="button" className="follow-thread" onClick={() => onFollow(thread.agent.id)}>
            <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
              <path d="M3 10 12 3 21 10V21H3ZM8 21V13H16V21M12 13V21" strokeLinejoin="round" />
              <path d="M9 14H15V20H9Z" fill="var(--amber)" stroke="none" />
            </svg>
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
  const { threads, activity, hosts, controls, warnings, only, toggle, total } = useQueue(lab);
  const attention = threads.filter(needsAttention);
  // A new connection starts at the current cursor. Show the snapshot until the first event arrives.
  const recent = activity.length ? [] : threads.slice(attention.length, attention.length + 5);
  if (!only && !activity.length && !threads.length && !lab.state.historyGapAt && !hosts.length && !warnings.length) {
    return (
      <div className="live-view" role="region" aria-label="T3 activity" tabIndex={0}>
        <EmptyActivity lab={lab} sample={sample} />
      </div>
    );
  }
  return (
    <div className="live-view" role="region" aria-label="T3 activity" tabIndex={0}>
      <div className="live-content">
        <Overview lab={lab} threads={threads} sample={sample} />
        {controls}
        {!sample && !hosts.length && total > 0 && (
          <label className="single-attention">
            <input type="checkbox" checked={only} onChange={toggle} /> Needs attention only
          </label>
        )}
        <h3>Needs attention <span>{attention.length}</span></h3>
        {attention.length ? (
          <ol className="live-list needs-attention">
            {attention.map((thread) => <ThreadRow key={thread.agent.id} thread={thread} onFollow={onFollow} showContext />)}
          </ol>
        ) : (
          <p>No requests or blockers in the current snapshot.</p>
        )}
        <h3>{recent.length ? "Latest thread updates" : "Recent activity"}</h3>
        {activity.length || recent.length ? (
          <ol className="live-list">
            {activity.map(({ event, label }) => <EventLine key={event.id} event={event} label={label} />)}
            {recent.map((thread) => <ThreadRow key={thread.agent.id} thread={thread} onFollow={onFollow} />)}
          </ol>
        ) : (
          <p>{only ? "No matching activity." : "New thread and workflow events will appear here."}</p>
        )}
      </div>
    </div>
  );
});

const PAGE_SIZE = 30;

export const Threads = memo(function Threads({ lab, sample, onFollow }: LiveProps) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const { threads, total, selected, hosts, controls, only, toggle, clear } = useQueue(lab, () => setLimit(PAGE_SIZE));
  const query = search.trim().toLowerCase();
  const filtered = !!query || only || !!selected;
  const results = threads.filter((thread) => {
    const { agent } = thread;
    return !query || [agent.name, agent.id, agent.task, selectedModel(agent), agent.modelFamily, statusLabel(thread), agent.threadId ? undefined : "workflow"]
      .some((value) => value?.toLowerCase().includes(query));
  });

  return (
    <div className="live-view" role="region" aria-label="T3 threads" tabIndex={0}>
      <div className="live-content">
        <Overview lab={lab} threads={results} total={total} filtered={filtered} sample={sample} />
        {controls}
        {total ? (
          <div className="live-filters">
            <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
              <circle cx="10" cy="10" r="6.8" />
              <path d="m15 15 6 6" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              aria-label="Search threads and workflows"
              placeholder="Name or model"
              value={search}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
              }}
              onChange={(event) => {
                setSearch(event.target.value);
                setLimit(PAGE_SIZE);
              }}
            />
            {!hosts.length && <label>
              <input
                type="checkbox"
                checked={only}
                onChange={toggle}
              />
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                <path d="M9 1 16 9 9 17 2 9Z" />
                <path d="m6 9 2 2 4-4" />
              </svg>
              <span><span className="visually-hidden">Needs </span>attention<span className="visually-hidden"> only</span></span>
            </label>}
            {filtered && (
              <button
                type="button"
                aria-label="Clear filters"
                onClick={() => {
                  setSearch("");
                  clear();
                }}
              >
                <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M4 4 16 16M4 16 16 4" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </div>
        ) : null}
        {results.length ? (
          <ol className="live-list">
            {results.slice(0, limit).map((thread) => <ThreadRow key={thread.agent.id} thread={thread} onFollow={onFollow} />)}
          </ol>
        ) : (
          <p role="status">{total ? "No matching threads or workflows." : sample ? "No sample threads." : "No threads received yet."}</p>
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
