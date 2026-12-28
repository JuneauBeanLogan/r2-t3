import type { FleetNode, FleetNodeId } from "@r2-t3/shared";
import { FLEET_NODE_IDS } from "@r2-t3/shared";
import type { StudioBus } from "./bus.ts";

export function rebalanceFleet(bus: StudioBus, fromNodeId: string): FleetNode[] {
  if (!(FLEET_NODE_IDS as readonly string[]).includes(fromNodeId)) {
    throw new Error("unknown fleet node");
  }
  const fleet = bus.store.fleet.map((node) => ({ ...node, worktrees: [...node.worktrees], quotas: { ...node.quotas } }));
  const selected = fleet.find((node) => node.id === fromNodeId);
  if (!selected) throw new Error("unknown fleet node");
  const source =
    selected.load > 12
      ? selected
      : [...fleet].sort((a, b) => b.load - a.load).find((node) => node.id !== selected.id && node.load > 12) ?? selected;
  const target =
    source.id === selected.id
      ? [...fleet].sort((a, b) => a.load - b.load).find((node) => node.id !== source.id)
      : selected;
  if (!target) throw new Error("no target node");

  const shift = Math.min(18, Math.max(0, source.load - 8));
  source.load = Math.max(8, source.load - shift);
  source.cpuHeadroom = 100 - source.load;
  target.load = Math.min(92, target.load + shift);
  target.cpuHeadroom = 100 - target.load;
  if (source.worktrees.length > 1) {
    const moved = source.worktrees.pop();
    if (moved) target.worktrees.push(moved);
  }

  bus.store.fleet = fleet;
  const loads = Object.fromEntries(fleet.map((node) => [node.id, node.load]));
  bus.publish({
    type: "fleet.rebalanced",
    source: "simulator",
    payload: {
      nodeId: target.id,
      fromNodeId: source.id as FleetNodeId,
      reason: "Shift Swarm Load",
      loads,
    },
  });
  return bus.store.fleet;
}
