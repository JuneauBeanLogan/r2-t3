import type { LabState } from "@r2-t3/shared";
import type { HistoryFrame } from "./useLab.ts";

export interface LedgerItem {
  id: string;
  kind: "handoff" | "approval" | "chain" | "control" | "nudge";
  who: string;
  what: string;
  why: string;
  at: string;
  before: LabState;
  after: LabState;
  reviewed: boolean;
  reverted: boolean;
}

export function diffLines(before: LabState, after: LabState): string[] {
  const lines: string[] = [];
  for (const agent of after.agents) {
    const previous = before.agents.find((item) => item.id === agent.id);
    if (!previous) continue;
    if (previous.stationId !== agent.stationId) {
      lines.push(`${agent.name}: ${previous.stationId} → ${agent.stationId}`);
    }
    if (previous.status !== agent.status) {
      lines.push(`${agent.name}: ${previous.status} → ${agent.status}`);
    }
  }
  for (const approval of after.approvals) {
    const previous = before.approvals.find((item) => item.id === approval.id);
    if (!previous) {
      lines.push(`Approval opened: ${approval.title}`);
    } else if (previous.status !== approval.status) {
      lines.push(`Approval ${approval.title}: ${previous.status} → ${approval.status}`);
    }
  }
  const beforeRig = before.computers.find((computer) => computer.stationId === "computer-rig");
  const afterRig = after.computers.find((computer) => computer.stationId === "computer-rig");
  if (beforeRig && afterRig && beforeRig.mode !== afterRig.mode) {
    lines.push(`Rig: ${beforeRig.mode} → ${afterRig.mode}`);
  }
  if (after.messages.length > before.messages.length) {
    const latest = after.messages.at(-1);
    if (latest) lines.push(`Nudge: ${latest.text}`);
  }
  return lines;
}

export function decisionsFromHistory(history: HistoryFrame[]): LedgerItem[] {
  const items: LedgerItem[] = [];
  for (let index = 1; index < history.length; index += 1) {
    const before = history[index - 1]!;
    const after = history[index]!;
    const lines = diffLines(before.state, after.state);
    if (lines.length === 0) continue;

    const moved = after.state.agents.find((agent) => {
      const previous = before.state.agents.find((item) => item.id === agent.id);
      return previous && previous.stationId !== agent.stationId;
    });
    const approval = after.state.approvals.find((item) => {
      const previous = before.state.approvals.find((entry) => entry.id === item.id);
      return !previous || previous.status !== item.status;
    });
    const beforeRig = before.state.computers.find((computer) => computer.stationId === "computer-rig");
    const afterRig = after.state.computers.find((computer) => computer.stationId === "computer-rig");
    const rigChanged = Boolean(beforeRig && afterRig && beforeRig.mode !== afterRig.mode);

    let kind: LedgerItem["kind"] = "handoff";
    let who = moved?.name ?? "Crew";
    let what = lines[0] ?? after.label;
    let why = after.label;
    if (approval?.title.includes("4-stage chain converged")) {
      kind = "chain";
      who = "Liora";
      what = "Chain converged";
      why = approval.title;
    } else if (approval) {
      kind = "approval";
      who = after.state.agents.find((agent) => agent.id === approval.agentId)?.name ?? "Rig";
      what = approval.status === "pending" ? "Approval requested" : `Approval ${approval.status}`;
      why = approval.title;
    } else if (after.state.messages.length > before.state.messages.length && !moved) {
      const latest = after.state.messages.at(-1);
      kind = "nudge";
      who = latest?.from ?? "Operator";
      what = "Nudge";
      why = latest?.text ?? after.label;
    } else if (rigChanged) {
      kind = "control";
      who = "Operator";
      what = `Rig ${afterRig?.mode ?? "changed"}`;
      why = "Pause or takeover on the computer rig";
    } else if (moved) {
      kind = "handoff";
      who = moved.name;
      what = `Handoff to ${moved.stationId}`;
      why = moved.speech ?? after.label;
    }

    items.push({
      id: after.id,
      kind,
      who,
      what,
      why,
      at: after.state.updatedAt,
      before: before.state,
      after: after.state,
      reviewed: false,
      reverted: false,
    });
  }
  return items.slice(-12);
}
