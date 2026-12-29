import { isDeepStrictEqual } from "node:util";
import { BOARD_FAMILIES, MODEL_LINE_FAMILY, type BoardCard, type BoardFamily, type SquadSeat } from "@r2-t3/shared";

export class BoardError extends Error {
  constructor(readonly status: 400 | 409, message: string) { super(message); }
}

function invalid(message = "Invalid board card"): never { throw new BoardError(400, message); }
function conflict(message: string): never { throw new BoardError(409, message); }

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function field(value: unknown, max = 128): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) invalid();
  return value.trim();
}

function agent(value: unknown) {
  const id = field(value).normalize("NFKC").toLowerCase();
  if (!/^[a-z0-9][a-z0-9_.-]*$/.test(id) || id === "skydive") invalid("Ineligible board agent");
  return id;
}

function family(value: unknown): BoardFamily {
  const key = field(value).normalize("NFKC").toLowerCase();
  if (Object.hasOwn(MODEL_LINE_FAMILY, key)) return MODEL_LINE_FAMILY[key as keyof typeof MODEL_LINE_FAMILY];
  return BOARD_FAMILIES.find(f => f === key) ?? invalid("Unknown board family");
}

function canonicalUrl(value: unknown) {
  const raw = field(value, 2048);
  if (!/^https?:\/\/[^/\s\\]+/i.test(raw) || /[\s\\]/.test(raw) || !URL.canParse(raw)) invalid("Invalid artifact URL");
  const url = new URL(raw);
  if (url.username || url.password) invalid("Invalid artifact URL");
  url.hash = "";
  return url.href;
}

function links(card: { artifactRef?: string; url?: string }) {
  return [card.url, card.artifactRef].filter((s): s is string => !!s && /^https?:/i.test(s)).map(canonicalUrl);
}

function seat(value: unknown): SquadSeat {
  const { agentId, modelFamily, role } = object(value);
  if (role !== "builder" && role !== "verifier" && role !== "scout") invalid();
  return { agentId: agent(agentId), modelFamily: family(modelFamily), role };
}

export type ResetCard = Extract<BoardCard, { type: "receipt" | "decision" }>;

// Only a host-supplied, exact evidence match can reset a topic. Neither a
// caller's hop nor a "verified" property is an authority.
export function nextBoardCard(cards: readonly BoardCard[], input: unknown, evidence: readonly ResetCard[] = []): BoardCard {
  const raw = object(input);
  const id = field(raw.id);
  const topicId = field(raw.topicId);
  const authorAgent = agent(raw.authorAgent);
  const modelFamily = family(raw.modelFamily);
  const at = field(raw.at);
  if (!Number.isFinite(Date.parse(at)) || raw.source !== "simulator") invalid();
  const text = field(raw.text, 4096);
  const blank = (value: unknown) => value === undefined || (typeof value === "string" && !value.trim());
  const artifactRef = blank(raw.artifactRef) ? undefined : field(raw.artifactRef, 2048);
  const url = blank(raw.url) ? undefined : canonicalUrl(raw.url);
  const artifact = artifactRef ? { artifactRef, ...(url && { url }) } : url ? { url } : invalid("Artifact required");
  const urls = links(artifact);
  if (cards.some(c => c.id === id)) conflict("Duplicate card");
  if (cards.length >= 1024) conflict("Simulator board is full");
  const topic = cards.filter(c => c.topicId === topicId);
  const head = topic.at(-1);
  function reply() {
    const parentId = field(raw.replyToId);
    return topic.find(c => c.id === parentId) ?? invalid("Missing topic parent");
  }
  const base = { id, topicId, authorAgent, modelFamily, at, text, source: "simulator" as const, ...artifact };
  if (raw.type === "receipt" || raw.type === "decision") {
    const parent = reply();
    if (parent !== head || parent.hop === 0) conflict("Stale board reset");
    const reset = { ...base, replyToId: parent.id, hop: 0 as const };
    let card: ResetCard;
    if (raw.type === "decision") {
      if (modelFamily !== "human") invalid("Human decision required");
      card = { ...reset, type: "decision" };
    } else {
      const run = object(raw.run);
      const outcome = raw.outcome;
      if (outcome !== "passed" && outcome !== "failed" && outcome !== "partial") invalid();
      const ref = { environmentId: field(run.environmentId), threadId: field(run.threadId), runId: field(run.runId) };
      if (cards.some(c => c.type === "receipt" && isDeepStrictEqual(c.run, ref))) conflict("Run already used");
      card = { ...reset, type: "receipt", run: ref, outcome };
    }
    if (!evidence.some(item => isDeepStrictEqual(item, card))) invalid("Unverified board reset");
    return card;
  }

  const hop = (head?.hop ?? 0) + 1;
  if (hop > 3) conflict("Topic requires verified evidence or a human decision");
  const entry = { ...base, hop: hop as 1 | 2 | 3 };
  switch (raw.type) {
    case "pitch":
      if (cards.some(c => c.type === "pitch" && links(c).some(link => urls.includes(link)))) conflict("Duplicate pitch URL");
      return { ...entry, type: "pitch" };
    case "critique": {
      const target = reply();
      if (target.modelFamily === modelFamily || target.authorAgent === authorAgent) invalid("Independent critique required");
      return { ...entry, type: "critique", replyToId: target.id };
    }
    case "squad_call": {
      const lead = agent(raw.lead);
      if (!Array.isArray(raw.seats) || ![2, 3].includes(raw.seats.length)) invalid();
      const seats = raw.seats.map(seat);
      for (const key of ["agentId", "modelFamily", "role"] as const) {
        if (new Set(seats.map(s => s[key])).size !== seats.length) invalid("Independent squad seats required");
      }
      return { ...entry, type: "squad_call", lead, seats: seats as [SquadSeat, SquadSeat, SquadSeat?],
        gate: field(raw.gate, 512), stopRule: field(raw.stopRule, 512) };
    }
    default: return invalid();
  }
}
