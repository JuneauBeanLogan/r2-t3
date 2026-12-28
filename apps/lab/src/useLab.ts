import { useEffect, useState } from "react";
import type { LabState, StudioEvent } from "@r2-t3/shared";
import { fetchState, subscribeLab } from "./api.ts";
import { frameFromEvent, handoffFrame, type BusFrame } from "./busFrames.ts";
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
  const [frames, setFrames] = useState<BusFrame[]>([]);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let stopLive: (() => void) | undefined;
    const stations = new Map<string, string>();

    const push = (snapshot: LabState, label: string) => {
      setState(snapshot);
      setError(null);
      setHistory((prev) => {
        const next = [...prev, { id: `${snapshot.updatedAt}_${prev.length}`, label, state: snapshot }];
        return next.slice(-20);
      });
    };

    const pushFrame = (frame: BusFrame) => {
      setFrames((prev) => [...prev, frame].slice(-80));
    };

    fetchState()
      .then((snapshot) => {
        if (cancelled) return;
        for (const agent of snapshot.agents) stations.set(agent.id, agent.stationId);
        push(snapshot, "Live floor");
        stopLive = subscribeLab(
          (next) => push(next, "Live floor"),
          (event: StudioEvent, next) => {
            push(next, eventLabel(event));
            if (event.type === "agent.state") {
              const previous = stations.get(event.payload.agentId);
              if (previous && previous !== event.payload.stationId) {
                const family =
                  event.payload.modelFamily ??
                  next.agents.find((agent) => agent.id === event.payload.agentId)?.modelFamily ??
                  "studio";
                pushFrame(handoffFrame(event.payload.agentId, previous, event.payload.stationId, family));
              }
              stations.set(event.payload.agentId, event.payload.stationId);
            }
            pushFrame(frameFromEvent(event, next));
          },
        );
      })
      .catch(() => {
        if (cancelled) return;
        setOffline(true);
        localLab.start();
        const stopState = localLab.subscribe((snapshot) => push(snapshot, "Sample floor"));
        const stopFrames = localLab.subscribeFrames(pushFrame);
        stopLive = () => {
          stopState();
          stopFrames();
        };
      });

    return () => {
      cancelled = true;
      stopLive?.();
      localLab.stop();
    };
  }, []);

  return {
    state,
    error,
    history,
    frames,
    offline,
    pushLocalFrame: (frame: BusFrame) => {
      setFrames((prev) => [...prev, frame].slice(-80));
    },
  };
}

function eventLabel(event: StudioEvent): string {
  if (event.type === "agent.message") return event.payload.text;
  if (event.type === "approval.requested") return event.payload.title;
  if (event.type === "thread.milestone") return event.payload.title;
  return event.type;
}
