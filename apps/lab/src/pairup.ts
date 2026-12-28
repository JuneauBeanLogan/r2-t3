import type { Agent } from "@r2-t3/shared";

const LINES: Record<string, [string, string, string]> = {
  "grok-bot": [
    "Checklist: schema weld is the long pole.",
    "Range safety says we freeze the bus contract.",
    "I can ship if the handoff stays typed.",
  ],
  duet: [
    "Two voices, one quiet patch — shall we rhyme the schema?",
    "Ochre dusk / the field names learn to breathe.",
    "I vote ship, with one softer noun.",
  ],
  astra: [
    "If the bus is unitary, the pair can commute.",
    "ψ holds. The eigenvalue of this diff is green.",
    "Consensus: keep the operator, drop the flourish.",
  ],
  muse: [
    "Okay but can we make the schema go viral?",
    "Double-tap the upgrade. Also I need more GPUs.",
    "Ship it. Then post the before/after.",
  ],
  dot: [
    "Pair locked. Three turns, no jitter.",
    "I am scoring both lines against the bus.",
    "Consensus upgrade is ready for a thumb.",
  ],
  "t3-neon": [
    "Don't ask what I built. The checks passed.",
    "The inexplicable bit is load-bearing.",
    "Ship. Or don't. It already works.",
  ],
  "t3-forge": [
    "Codex pass: types first, jokes later.",
    "I can land the patch in one turn.",
    "Ship if the tests stay green.",
  ],
  skydive: [
    "I will hold the peek while you argue.",
    "Rig stays warm. No takeover yet.",
    "If you ship, I watch the rollout.",
  ],
  "slack-radio": [
    "Squad is listening.",
    "I will relay the consensus.",
    "Ship note drafted.",
  ],
};

export function debateLines(agent: Agent): [string, string, string] {
  return LINES[agent.id] ?? LINES[agent.kind] ?? [
    `${agent.name} is in.`,
    `${agent.name} holds the line.`,
    `${agent.name} will follow the bus.`,
  ];
}

export function consensusText(a: Agent, b: Agent): string {
  return `${a.name} + ${b.name}: keep the Studio Bus typed, ship the quieter schema, and hold the rig for a human approve.`;
}
