import type { StudioBus } from "./bus.ts";
import { newId } from "./ids.ts";

export const MISSION_CHAIN_STAGES = [
  {
    id: "scaffold",
    agentId: "grok-bot",
    kind: "grok-bot",
    modelFamily: "xai",
    stationId: "computer-rig",
    speech: "Scaffold welded. Chassis is square.",
  },
  {
    id: "cage-match",
    agentId: "duet",
    kind: "duet",
    modelFamily: "anthropic",
    stationId: "review-desk",
    speech: "Duet holds the quiet schema.",
  },
  {
    id: "audit",
    agentId: "t3-neon",
    kind: "t3-thread",
    modelFamily: "google",
    stationId: "build-bay",
    speech: "Edge-case audit passed. The inexplicable bit held.",
  },
] as const;

export interface MissionChainResult {
  ok: true;
  stages: number;
  approvalId: string;
}

function wait(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runMissionChain(
  bus: StudioBus,
  options: { delayMs?: number } = {},
): Promise<MissionChainResult> {
  const delayMs = options.delayMs ?? 700;

  bus.publish({
    type: "agent.state",
    source: "simulator",
    payload: {
      agentId: "grok-bot",
      kind: "grok-bot",
      modelFamily: "xai",
      stationId: "computer-rig",
      status: "working",
      task: "Stage 1 · weld scaffold",
      speech: MISSION_CHAIN_STAGES[0].speech,
    },
  });
  bus.publish({
    type: "agent.message",
    source: "simulator",
    payload: { agentId: "grok-bot", from: "Grok Bot", text: MISSION_CHAIN_STAGES[0].speech },
  });
  await wait(delayMs);

  bus.publish({
    type: "agent.state",
    source: "simulator",
    payload: {
      agentId: "duet",
      kind: "duet",
      modelFamily: "anthropic",
      stationId: "review-desk",
      status: "talking",
      task: "Stage 2 · cage-match",
      speech: MISSION_CHAIN_STAGES[1].speech,
    },
  });
  bus.publish({
    type: "agent.state",
    source: "simulator",
    payload: {
      agentId: "astra",
      kind: "astra",
      modelFamily: "studio",
      stationId: "review-desk",
      status: "talking",
      task: "Stage 2 · cage-match",
      speech: "Astra: keep the operator, drop the flourish.",
    },
  });
  bus.publish({
    type: "agent.message",
    source: "simulator",
    payload: { agentId: "duet", from: "Duet", text: MISSION_CHAIN_STAGES[1].speech },
  });
  bus.publish({
    type: "agent.message",
    source: "simulator",
    payload: { agentId: "astra", from: "Astra", text: "Astra: keep the operator, drop the flourish." },
  });
  await wait(delayMs);

  bus.publish({
    type: "agent.state",
    source: "simulator",
    payload: {
      agentId: "t3-neon",
      kind: "t3-thread",
      modelFamily: "google",
      name: "Neon",
      stationId: "build-bay",
      status: "working",
      task: "Stage 3 · edge-case audit",
      speech: MISSION_CHAIN_STAGES[2].speech,
    },
  });
  bus.publish({
    type: "agent.message",
    source: "simulator",
    payload: { agentId: "t3-neon", from: "Neon", text: MISSION_CHAIN_STAGES[2].speech },
  });
  await wait(delayMs);

  const approvalId = newId("appr_chain");
  bus.publish({
    type: "approval.requested",
    source: "simulator",
    payload: {
      approvalId,
      agentId: "grok-bot",
      stationId: "computer-rig",
      title: "4-stage chain converged — tap to ship",
      detail: "Grok Bot, Duet, Astra, and Neon finished the relay. One thumb ships it.",
      command: "ship mission-chain",
    },
  });
  bus.publish({
    type: "agent.message",
    source: "simulator",
    payload: {
      agentId: "grok-bot",
      from: "Liora",
      text: "4-stage chain converged — tap to ship",
    },
  });

  return { ok: true, stages: 4, approvalId };
}
