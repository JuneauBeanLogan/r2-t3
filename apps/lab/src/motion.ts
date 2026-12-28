import { useEffect, useRef, useState } from "react";
import type { Agent, LabState, Station } from "@r2-t3/shared";

export interface PipPose {
  x: number;
  y: number;
  walking: boolean;
}

function targetFor(agent: Agent, state: LabState): { x: number; y: number } {
  const station = state.stations.find((item) => item.id === agent.stationId);
  const index = state.agents.findIndex((item) => item.id === agent.id);
  const col = index % 5;
  const row = Math.floor(index / 5);
  const aisleX = 14 + col * 18;
  const stationX = station?.x ?? 50;
  return {
    x: Math.min(90, Math.max(10, stationX * 0.22 + aisleX * 0.78)),
    y: 76 + row * 12,
  };
}

export function useWalkPoses(state: LabState | null): Record<string, PipPose> {
  const [poses, setPoses] = useState<Record<string, PipPose>>({});
  const posesRef = useRef(poses);
  posesRef.current = poses;

  useEffect(() => {
    if (!state) return;
    let frame = 0;
    const start = performance.now();
    const from: Record<string, { x: number; y: number }> = {};
    const to: Record<string, { x: number; y: number }> = {};
    for (const agent of state.agents) {
      const dest = targetFor(agent, state);
      to[agent.id] = dest;
      from[agent.id] = posesRef.current[agent.id] ?? dest;
    }

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      const eased = 1 - (1 - t) ** 3;
      const next: Record<string, PipPose> = {};
      for (const agent of state.agents) {
        const a = from[agent.id]!;
        const b = to[agent.id]!;
        next[agent.id] = {
          x: a.x + (b.x - a.x) * eased,
          y: a.y + (b.y - a.y) * eased,
          walking: t < 1 && (Math.abs(a.x - b.x) > 0.4 || Math.abs(a.y - b.y) > 0.4),
        };
      }
      setPoses(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state?.agents.map((agent) => `${agent.id}:${agent.stationId}`).join("|")]);

  return poses;
}

export function stationTone(station: Station, state: LabState): "idle" | "active" | "waiting" {
  if (station.id === "computer-rig") {
    if (state.approvals.some((approval) => approval.status === "pending")) return "waiting";
    const mode = state.computers.find((computer) => computer.stationId === "computer-rig")?.mode;
    if (mode === "paused" || mode === "taken-over") return "waiting";
    if (mode === "running") return "active";
  }
  const occupants = state.agents.filter((agent) => agent.stationId === station.id);
  if (occupants.some((agent) => agent.status === "waiting")) return "waiting";
  if (occupants.some((agent) => agent.status === "working" || agent.status === "talking")) return "active";
  return "idle";
}
