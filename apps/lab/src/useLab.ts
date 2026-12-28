import { useEffect, useState } from "react";
import type { LabState, StudioEvent } from "@r2-t3/shared";
import { fetchState, markLink, markOfflineLab, subscribeLab, type LabLink } from "./api.ts";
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
  const [link, setLink] = useState<LabLink>("disconnected");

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

    const startSimulator = () => {
      markOfflineLab();
      setLink("simulator");
      localLab.start();
      const stopState = localLab.subscribe((snapshot) => push(snapshot, "Sample floor"));
      const stopFrames = localLab.subscribeFrames(pushFrame);
      stopLive = () => {
        stopState();
        stopFrames();
      };
    };

    fetchState()
      .then((snapshot) => {
        if (cancelled) return;
        const nextLink: LabLink =
          snapshot.mode === "t3-degraded" ? "stale" : snapshot.mode === "simulator" ? "simulator" : "live";
        markLink(nextLink);
        setLink(nextLink);
        for (const agent of snapshot.agents) stations.set(agent.id, agent.stationId);
        push(snapshot, nextLink === "live" ? "Live floor" : nextLink === "stale" ? "Stale floor" : "Simulator floor");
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
          () => {
            if (cancelled) return;
            markLink("stale");
            setLink("stale");
          },
        );
      })
      .catch(() => {
        if (cancelled) return;
        markLink("disconnected");
        setLink("disconnected");
        setError("Studio Bus disconnected. Start the labeled simulator to continue.");
      });

    return () => {
      cancelled = true;
      stopLive?.();
      localLab.stop();
    };
  }, []);

  const startLabeledSimulator = () => {
    markOfflineLab();
    setLink("simulator");
    setError(null);
    localLab.start();
    localLab.subscribe((snapshot) => {
      setState(snapshot);
      setHistory((prev) => [...prev, { id: `${snapshot.updatedAt}_${prev.length}`, label: "Sample floor", state: snapshot }].slice(-20));
    });
    localLab.subscribeFrames((frame) => setFrames((prev) => [...prev, frame].slice(-80)));
  };

  return {
    state,
    error,
    history,
    frames,
    link,
    offline: link === "simulator",
    startLabeledSimulator,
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
