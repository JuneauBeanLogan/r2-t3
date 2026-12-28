import { useEffect, useState } from "react";
import type { LabState, StudioEvent } from "@r2-t3/shared";
import { fetchState, subscribeLab } from "./api.ts";
import { localLab } from "./localLab.ts";

export interface HistoryFrame {
  id: string;
  label: string;
  state: LabState;
}

export function useLab() {
  const [state, setState] = useState<LabState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryFrame[]>([]);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let stopLive: (() => void) | undefined;

    const push = (snapshot: LabState, label: string) => {
      setState(snapshot);
      setError(null);
      setHistory((prev) => {
        const next = [...prev, { id: `${snapshot.updatedAt}_${prev.length}`, label, state: snapshot }];
        return next.slice(-20);
      });
    };

    fetchState()
      .then((snapshot) => {
        if (cancelled) return;
        push(snapshot, "Live floor");
        stopLive = subscribeLab(
          (next) => push(next, "Live floor"),
          (event: StudioEvent, next) => push(next, eventLabel(event)),
        );
      })
      .catch(() => {
        if (cancelled) return;
        setOffline(true);
        localLab.start();
        stopLive = localLab.subscribe((snapshot) => push(snapshot, "Sample floor"));
      });

    return () => {
      cancelled = true;
      stopLive?.();
      localLab.stop();
    };
  }, []);

  return { state, error, history, offline };
}

function eventLabel(event: StudioEvent): string {
  if (event.type === "agent.message") return event.payload.text;
  if (event.type === "approval.requested") return event.payload.title;
  if (event.type === "thread.milestone") return event.payload.title;
  return event.type;
}
