import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { bearing, pointedView, VIEWS, type Tab } from "./compass.ts";
import { Lens, ViewMark } from "./Lens.tsx";
import "./compass.css";

interface Props {
  tab: Tab;
  tabs: readonly Tab[];
  select: (next: Tab) => void;
  unread?: boolean;
  peek: (view: Tab) => ReactNode;
}

export function Compass({ tab, tabs, select, unread, peek }: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Tab>();
  const stroke = useRef<{ id: number; x: number; y: number; expanded: boolean; moved: boolean } | undefined>(undefined);
  const ignoreClick = useRef(false);
  const [cursor, setCursor] = useState<Tab>();
  const pointing = preview ?? cursor ?? tab;

  function finish(next?: Tab) {
    stroke.current = undefined;
    setOpen(false);
    setCursor(undefined);
    setPreview(undefined);
    if (next) select(next);
  }

  useLayoutEffect(() => {
    if (!open || !cursor) return;
    options.current?.querySelector<HTMLButtonElement>("#tab-" + cursor)?.focus({ preventScroll: true });
  }, [open, cursor]);

  useEffect(() => {
    const cancel = () => finish();
    window.addEventListener("hashchange", cancel);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("hashchange", cancel);
      window.removeEventListener("blur", cancel);
    };
  }, []);

  function keyboard(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      finish();
      trigger.current?.focus({ preventScroll: true });
      return;
    }
    const { key } = event;
    if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(key)) return;
    event.preventDefault();
    // A keyboard visit has the same contract as a slide. Nothing in
    // the app changes until Enter or Space activates the focused tab.
    const step = key === "ArrowRight" || key === "ArrowUp" ? 1 : -1;
    const index = key === "Home" ? 0 : key === "End" ? tabs.length - 1
      : (tabs.indexOf(cursor ?? tab) + step + tabs.length) % tabs.length;
    setPreview(undefined);
    setCursor(tabs[index]);
    setOpen(true);
  }

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    ignoreClick.current = true;
    stroke.current = { id: event.pointerId, x: event.clientX, y: event.clientY, expanded: open, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    setOpen(true);
  }

  // An off-center thumb can trace a different angle from the center of
  // the lens. A visible label under the finger always wins over direction.
  function aim(event: PointerEvent<HTMLButtonElement>, x: number, y: number) {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[role="tab"]');
    if (target && options.current?.contains(target)) {
      return tabs.find((tab) => target.id === "tab-" + tab);
    }
    return pointedView(tabs, x, y);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const start = stroke.current;
    if (!start || start.id !== event.pointerId) return;
    const x = start.x - event.clientX;
    const y = start.y - event.clientY;
    if (!start.moved && Math.hypot(x, y) < 10) return;
    start.moved = true;
    setPreview(aim(event, x, y));
  }

  // Merely visiting a direction must never mark a message read or pause a scene.
  function up(event: PointerEvent<HTMLButtonElement>) {
    const start = stroke.current;
    if (!start || start.id !== event.pointerId) return;
    stroke.current = undefined;
    const x = start.x - event.clientX;
    const y = start.y - event.clientY;
    if (start.moved || Math.hypot(x, y) >= 10) finish(aim(event, x, y));
    else if (start.expanded) finish();
  }

  function cancelPointer(event: PointerEvent<HTMLButtonElement>) {
    if (stroke.current?.id === event.pointerId) finish();
  }

  return (
    <nav className="compass" data-open={open} aria-label="Studio views" onKeyDown={keyboard}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && !stroke.current) finish();
      }}>
      {open && <div className="nightfall" aria-hidden="true" onPointerDown={(event) => event.preventDefault()} onClick={() => finish()}>
        {peek(pointing)}
      </div>}
      <button ref={trigger} className="view-control" type="button"
        aria-expanded={open} aria-controls={id} aria-describedby={id + "-hint"}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancelPointer}
        onLostPointerCapture={cancelPointer} onContextMenu={(event) => event.preventDefault()}
        onClick={(e) => {
          if (ignoreClick.current && e.detail) { ignoreClick.current = false; return; }
          if (open) finish();
          else {
            if (!e.detail) setCursor(tab);
            setOpen(true);
          }
        }}>
        <Lens unread={unread} />
        <span>Views</span>
      </button>
      <span id={id + "-hint"} className="visually-hidden">
        {VIEWS[tab]}. {unread && "New message. "}Tap for views or slide toward one.
      </span>
      <div id={id} ref={options} role="tablist" aria-label="R2-T3" className="tabs" hidden={!open}>
        <svg className="compass-map" viewBox="0 0 180 180" fill="none" aria-hidden="true">
          <path d="M-12 180A192 192 0 0 1 180-12" stroke="#9bccde" opacity=".35" strokeDasharray="1 5" />
          <path d="M0 180A180 180 0 0 1 180 0M32 180A148 148 0 0 1 180 32" stroke="#8ac8c1" opacity=".32" />
          <circle cx="180" cy="180" r="70" stroke="#568387" opacity=".7" strokeDasharray="1 6" />
          <g transform={`rotate(${bearing(tabs.indexOf(pointing), tabs.length)} 180 180)`}>
            <path d="M143 180H32" stroke="var(--mint)" opacity=".7" />
            <path d="M115 180l-5 3-5-3 5-3Z" fill="#ffd28c" />
          </g>
        </svg>
        {tabs.map((view, i) => {
          const angle = bearing(i, tabs.length) * Math.PI / 180;
          return <button key={view} role="tab" type="button" id={"tab-" + view}
            aria-controls={"panel-" + view} aria-label={VIEWS[view]} aria-selected={tab === view}
            data-pointed={pointing === view || undefined} tabIndex={(cursor ?? tab) === view ? 0 : -1}
            style={{ right: `calc(var(--reach) * ${Math.cos(angle)})`, bottom: `calc(var(--reach) * ${Math.sin(angle)})` }}
            onMouseEnter={() => setPreview(view)} onMouseLeave={() => setPreview(undefined)}
            onClick={() => { finish(view); trigger.current?.focus({ preventScroll: true }); }}>
            <ViewMark view={view} />
            <span>{view === "talk" ? "Talk" : VIEWS[view]}</span>
            {view === "talk" && unread && <i aria-hidden="true" />}
          </button>;
        })}
      </div>
    </nav>
  );
}
