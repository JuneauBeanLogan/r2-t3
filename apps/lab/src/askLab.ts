import type { LabState } from "@r2-t3/shared";
import type { LedgerItem } from "./ledger.ts";
import type { HistoryFrame } from "./useLab.ts";

export interface LabCitation {
  id: string;
  label: string;
  historyId: string;
}

export interface LabAnswer {
  text: string;
  citations: LabCitation[];
}

function cite(item: LedgerItem): LabCitation {
  return { id: item.id, label: `${item.who} · ${item.what}`, historyId: item.id };
}

export function askLab(
  question: string,
  state: LabState,
  ledger: LedgerItem[],
  history: HistoryFrame[],
): LabAnswer {
  const q = question.trim().toLowerCase();
  if (!q) return { text: "I don't know from lab state", citations: [] };

  if (/\b(block|blocking|ship|stuck)\b/.test(q)) {
    const pending = state.approvals.filter((item) => item.status === "pending");
    const waiting = state.agents.filter((agent) => agent.status === "waiting" || agent.status === "blocked");
    const citations = ledger.filter((item) => item.kind === "approval" || item.kind === "chain").slice(-3).map(cite);
    if (citations.length === 0 && history.at(-1)) {
      citations.push({ id: history.at(-1)!.id, label: "Latest lab snapshot", historyId: history.at(-1)!.id });
    }
    if (pending.length === 0 && waiting.length === 0) {
      return { text: "Nothing in lab state is blocking ship.", citations };
    }
    const bits = [
      pending.length ? `${pending.length} pending approval${pending.length === 1 ? "" : "s"}: ${pending.map((item) => item.title).join("; ")}` : null,
      waiting.length ? `waiting: ${waiting.map((agent) => agent.name).join(", ")}` : null,
    ].filter(Boolean);
    return { text: bits.join(". "), citations };
  }

  if (/\bauth\b/.test(q)) {
    const hits = [
      ...state.messages.filter((message) => /auth|2fa|approve|device/i.test(message.text)),
      ...ledger.filter((item) => /auth|2fa|approve|device/i.test(`${item.what} ${item.why}`)),
    ];
    if (hits.length === 0) return { text: "I don't know from lab state", citations: [] };
    const citations = ledger
      .filter((item) => /auth|2fa|approve|device/i.test(`${item.what} ${item.why}`))
      .slice(-3)
      .map(cite);
    const names = state.messages
      .filter((message) => /auth|2fa|approve|device/i.test(message.text))
      .map((message) => message.from);
    return {
      text: names.length ? `${[...new Set(names)].join(", ")} touched auth-related floor traffic.` : "Auth shows up on the Undo Rail.",
      citations,
    };
  }

  const named = state.agents.find((agent) => q.includes(agent.name.toLowerCase()) || q.includes(agent.id));
  if (named && /\b(decid|decision|said|did)\b/.test(q)) {
    const items = ledger.filter((item) => item.who === named.name || item.after.agents.some((agent) => agent.id === named.id && agent.speech));
    const speech = [...state.messages].reverse().find((message) => message.agentId === named.id);
    if (!speech && items.length === 0) return { text: "I don't know from lab state", citations: [] };
    return {
      text: speech ? `${named.name}: ${speech.text}` : `${named.name} has ledger activity.`,
      citations: items.slice(-3).map(cite),
    };
  }

  if (/\bfleet|zamboni|rushbox|cloud\b/.test(q)) {
    const fleet = state.fleet ?? [];
    if (fleet.length === 0) return { text: "I don't know from lab state", citations: [] };
    return {
      text: fleet.map((node) => `${node.name} load ${node.load}`).join(" · "),
      citations: history.slice(-1).map((frame) => ({ id: frame.id, label: "Fleet telemetry", historyId: frame.id })),
    };
  }

  if (/\bchain|mission\b/.test(q)) {
    const chain = ledger.filter((item) => item.kind === "chain");
    if (chain.length === 0) return { text: "I don't know from lab state", citations: [] };
    return { text: chain.at(-1)!.why, citations: chain.slice(-2).map(cite) };
  }

  return { text: "I don't know from lab state", citations: [] };
}
