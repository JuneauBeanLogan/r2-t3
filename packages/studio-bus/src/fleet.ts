import type { FleetNode } from "@r2-t3/shared";
import type { StudioBus } from "./bus.ts";
import { NormalizeError } from "./normalize.ts";

export function rebalanceFleet(bus: StudioBus, fromNodeId: string): FleetNode[] {
  const fleet = bus.store.fleet;
  const selected = fleet.find((node) => node.id === fromNodeId);
  if (!selected) throw new NormalizeError("unknown fleet node");
  const source =
    selected.load > 12
      ? selected
      : [...fleet].sort((a, b) => b.load - a.load).find((node) => node.id !== selected.id && node.load > 12) ?? selected;
  const target =
    source.id === selected.id
      ? [...fleet].sort((a, b) => a.load - b.load).find((node) => node.id !== source.id)
      : selected;
  if (!target) throw new Error("no target node");

  const shift = Math.max(0, Math.min(18, source.load - 8, 92 - target.load));
  const loads = Object.fromEntries(fleet.map((node) => [node.id, node.load]));
  loads[source.id] = source.load - shift;
  loads[target.id] = target.load + shift;
  bus.publish({
    type: "fleet.rebalanced",
    source: "simulator",
    payload: {
      nodeId: target.id,
      fromNodeId: source.id,
      reason: "Shift Swarm Load",
      loads,
    },
  });
  return structuredClone(bus.store.fleet);
}
