import type { Agent, LabState, ModelFamily, StationId } from "@r2-t3/shared";

export type MissionPresetId = "cage-match" | "quality-gate" | "worktrees" | "pause-takeover" | "mission-chain";

export interface MissionPreset {
  id: MissionPresetId;
  label: string;
}

export const MISSION_PRESETS: MissionPreset[] = [
  { id: "cage-match", label: "Model Cage-Match: Duet vs Astra" },
  { id: "quality-gate", label: "Run Pre-PR Quality Gate" },
  { id: "worktrees", label: "Dispatch Parallel Worktrees" },
  { id: "pause-takeover", label: "Pause Fleet & Take Over" },
  { id: "mission-chain", label: "Run 4-stage Mission Chain" },
];

export interface RoutedMission {
  agentIds: string[];
  family: ModelFamily;
  stationId: StationId;
  text: string;
  preset?: MissionPresetId;
}

const FAMILY_HINTS: Array<{ pattern: RegExp; agentId: string; family: ModelFamily; stationId: StationId }> = [
  { pattern: /\b(duet|claude|anthropic)\b/i, agentId: "duet", family: "anthropic", stationId: "review-desk" },
  { pattern: /\b(astra|quantum)\b/i, agentId: "astra", family: "studio", stationId: "build-bay" },
  { pattern: /\b(grok|xai|x\.ai)\b/i, agentId: "grok-bot", family: "xai", stationId: "computer-rig" },
  { pattern: /\b(forge|codex|openai)\b/i, agentId: "t3-forge", family: "openai", stationId: "code-bench" },
  { pattern: /\b(neon|gemini|google)\b/i, agentId: "t3-neon", family: "google", stationId: "build-bay" },
  { pattern: /\b(muse|social)\b/i, agentId: "muse", family: "studio", stationId: "code-bench" },
  { pattern: /\b(dot|intake)\b/i, agentId: "dot", family: "studio", stationId: "review-desk" },
  { pattern: /\b(skydive|rig)\b/i, agentId: "skydive", family: "studio", stationId: "computer-rig" },
  { pattern: /\b(slack|squad)\b/i, agentId: "slack-radio", family: "squad", stationId: "slack-radio" },
];

export function routeDirective(text: string, state: LabState): RoutedMission {
  const trimmed = text.trim();
  const preset = matchPreset(trimmed);
  if (preset === "cage-match") {
    return {
      agentIds: ["duet", "astra"],
      family: "anthropic",
      stationId: "review-desk",
      text: trimmed,
      preset,
    };
  }
  if (preset === "quality-gate") {
    return {
      agentIds: ["t3-forge", "t3-neon", "dot"],
      family: "openai",
      stationId: "review-desk",
      text: trimmed,
      preset,
    };
  }
  if (preset === "worktrees") {
    return {
      agentIds: ["t3-forge", "t3-neon"],
      family: "openai",
      stationId: "code-bench",
      text: trimmed,
      preset,
    };
  }
  if (preset === "mission-chain") {
    return {
      agentIds: ["grok-bot", "duet", "astra", "t3-neon"],
      family: "xai",
      stationId: "computer-rig",
      text: trimmed,
      preset,
    };
  }
  if (preset === "pause-takeover") {
    return {
      agentIds: ["grok-bot"],
      family: "xai",
      stationId: "computer-rig",
      text: trimmed,
      preset,
    };
  }

  const hint = FAMILY_HINTS.find((item) => item.pattern.test(trimmed));
  if (hint && state.agents.some((agent) => agent.id === hint.agentId)) {
    return { agentIds: [hint.agentId], family: hint.family, stationId: hint.stationId, text: trimmed };
  }

  const fallback = state.agents.find((agent) => agent.kind === "grok-bot") ?? state.agents[0];
  return {
    agentIds: fallback ? [fallback.id] : [],
    family: fallback?.modelFamily ?? "xai",
    stationId: fallback?.stationId ?? "computer-rig",
    text: trimmed,
  };
}

export function matchPreset(text: string): MissionPresetId | undefined {
  const value = text.toLowerCase();
  if (value.includes("cage-match") || value.includes("duet vs astra")) return "cage-match";
  if (value.includes("quality gate") || value.includes("pre-pr")) return "quality-gate";
  if (value.includes("worktree")) return "worktrees";
  if (value.includes("pause fleet") || value.includes("take over")) return "pause-takeover";
  if (value.includes("mission chain") || value.includes("4-stage")) return "mission-chain";
  return undefined;
}

export function agentsFor(route: RoutedMission, state: LabState): Agent[] {
  return route.agentIds
    .map((id) => state.agents.find((agent) => agent.id === id))
    .filter((agent): agent is Agent => Boolean(agent));
}
