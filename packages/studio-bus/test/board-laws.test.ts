import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { type ResetCard, nextBoardCard } from "../src/board.ts";
import { StudioBus } from "../src/bus.ts";
import { startServer } from "../src/server.ts";

const base = {
  topicId: "release", source: "simulator", text: "Review the build", at: "2026-12-29T00:00:00Z",
  artifactRef: "build-1", authorAgent: "dot", modelFamily: "openai",
} as const;
const pitch = { ...base, type: "pitch", id: "p", url: "https://example.invalid/build" };
const critique = {
  ...base, type: "critique", id: "c", replyToId: "p", authorAgent: "duet", modelFamily: " Claude ",
};
const squad = {
  ...base, type: "squad_call", id: "s", lead: "dot", gate: "tests", stopRule: "one run",
  seats: [
    { agentId: "dot", role: "builder", modelFamily: "gpt" },
    { agentId: "duet", role: "verifier", modelFamily: "anthropic" },
  ],
};
const receipt: ResetCard = {
  ...base, id: "r", type: "receipt", replyToId: "s", hop: 0, outcome: "passed",
  run: { environmentId: "air", threadId: "t", runId: "one" },
};
const decision: ResetCard = {
  ...base, id: "d", type: "decision", replyToId: "s", authorAgent: "operator", modelFamily: "human", hop: 0,
};

function path() {
  const root = mkdtempSync(join(tmpdir(), "r2-board-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  return join(root, "log");
}

async function serve(bus: StudioBus) {
  const server = startServer({ bus, port: 0, readToken: "reader", writeToken: "writer", webhook: {} });
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  const endpoint = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/board/cards";
  return (card?: unknown, token = "writer") => fetch(endpoint, {
    method: card ? "POST" : "GET", body: JSON.stringify(card),
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
  });
}

it.each(["openai", " OpenAI ", "GPT", "codex", "Ｃｏｄｅｘ"])("blocks family alias %s", modelFamily => {
  const parent = nextBoardCard([], pitch);
  expect(() => nextBoardCard([parent], { ...critique, modelFamily })).toThrow(/Independent/);
  expect(parent.hop).toBe(1);
});

it.each(["anthropic", "google", "xai", "studio", "human"])("allows an independent %s review", modelFamily => {
  const parent = nextBoardCard([], pitch);
  expect(nextBoardCard([parent], { ...critique, modelFamily })).toMatchObject({ hop: 2, modelFamily });
});

it.each([pitch, critique, squad, receipt, decision])("requires evidence on $type", card => {
  const bus = new StudioBus({ boardEvidence: [receipt, decision] });
  for (const previous of [pitch, critique, squad]) {
    if (previous.type === card.type) break;
    bus.postBoardCard(previous);
  }
  expect(() => bus.postBoardCard({ ...card, artifactRef: "  ", url: undefined })).toThrow();
});

it("rejects invalid roster entries, malformed seats, identity spoofing and unsupported URL schemes", () => {
  for (const input of [
    { ...pitch, authorAgent: " SkYdIvE " }, { ...pitch, modelFamily: "unknown" },
    { ...pitch, url: "javascript:alert(1)" }, { ...pitch, url: "https://u:p@example.invalid" },
    { ...pitch, source: "t3" }, { ...squad, lead: "skydive" },
    { ...squad, seats: [squad.seats[0], { ...squad.seats[1], agentId: "skydive" }] },
    { ...squad, seats: [squad.seats[0], { ...squad.seats[1], modelFamily: "codex" }] },
    { ...squad, seats: [] }, { ...squad, stopRule: "" },
  ]) expect(() => nextBoardCard([], input)).toThrow();
});

it("enforces HTTP errors, per-topic counters, URL dedupe and the read-only boundary", async () => {
  const bus = new StudioBus();
  const request = await serve(bus);
  expect((await request(pitch, "reader")).status).toBe(403);
  expect((await request(critique)).status).toBe(400);
  expect((await request({ ...pitch, authorAgent: "SKYDIVE" })).status).toBe(400);
  expect((await request({ ...pitch, url: undefined, artifactRef: "" })).status).toBe(400);
  expect((await request({ ...pitch, hop: 3, artifactRef: " " })).status).toBe(201);
  for (const bad of [{ modelFamily: "codex" }, { topicId: "other" }, { authorAgent: "dot" }]) {
    expect((await request({ ...critique, ...bad })).status).toBe(400);
  }
  expect((await request({ ...pitch, id: "url2", topicId: "other", url: "https://EXAMPLE.invalid:443/build#part" })).status).toBe(409);
  expect((await request({ ...pitch, id: "url3", artifactRef: pitch.url, url: undefined })).status).toBe(409);
  expect((await request(critique)).status).toBe(201);
  expect((await request(squad)).status).toBe(201);
  for (const card of [receipt, decision]) expect((await request({ ...card, verified: true })).status).toBe(400);
  expect((await request({ ...base, type: "pitch", id: "four", hop: 0 })).status).toBe(409);
  expect((await request({ ...base, type: "pitch", id: "other", topicId: "other" })).status).toBe(201);
  expect((await (await request(undefined, "reader")).json()).cards.map((c: { hop: number }) => c.hop)).toEqual([1, 2, 3, 1]);
  expect(bus.snapshot().agents).toEqual([]);
});

it.each(["t3-live", "t3-degraded"] as const)("disables simulator board writes in %s", async mode => {
  const request = await serve(new StudioBus({ mode }));
  expect((await request(pitch)).status).toBe(409);
});

it.each([receipt, decision])("binds the verified $type reset to its exact evidence across restart", async reset => {
  const logPath = path();
  const bus = new StudioBus({ logPath, boardEvidence: [reset] });
  const request = await serve(bus);
  for (const card of [pitch, critique, squad]) expect((await request(card)).status).toBe(201);
  const fault = reset.type === "receipt" ? { run: { ...reset.run, runId: "wrong" } } : { modelFamily: "openai" };
  expect((await request({ ...reset, ...fault })).status).toBe(400);
  expect((await request({ ...reset, replyToId: "p" })).status).toBe(409);
  expect((await request(reset)).status).toBe(201);
  expect((await request(reset)).status).toBe(409);
  const resumed = new StudioBus({ logPath });
  expect(resumed.postBoardCard({ ...base, type: "pitch", id: "next" }).hop).toBe(1);
  resumed.compact();
  const restored = new StudioBus({ logPath });
  expect(restored.boardCards().map(c => c.hop)).toEqual([1, 2, 3, 0, 1]);
  expect(() => restored.postBoardCard({ ...pitch, id: "again" })).toThrow(/Duplicate pitch/);
});

it("never commits failed appends or exposes mutable board state", () => {
  const logPath = path();
  const failed = new StudioBus({ logPath });
  mkdirSync(logPath);
  expect(() => failed.postBoardCard(pitch)).toThrow();
  expect(failed.boardCards()).toEqual([]);
  const bus = new StudioBus();
  bus.postBoardCard(pitch).hop = 0;
  bus.boardCards()[0]!.hop = 0;
  expect(bus.postBoardCard(critique).hop).toBe(2);
});

it("rejects reuse of the same run under a new receipt ID even after compaction", () => {
  const logPath = path();
  const replay = { ...receipt, id: "replay", replyToId: "next" };
  const bus = new StudioBus({ logPath, boardEvidence: [receipt] });
  for (const card of [pitch, critique, squad, receipt, { ...base, id: "next", type: "pitch" }]) {
    bus.postBoardCard(card);
  }
  bus.compact();
  const restored = new StudioBus({ logPath, boardEvidence: [replay] });
  expect(() => restored.postBoardCard(replay)).toThrow(/Run already used/);
  expect(restored.boardCards().at(-1)?.hop).toBe(1);
});

it("serializes competing third-hop submissions and never trusts supplied counters", async () => {
  const bus = new StudioBus();
  const request = await serve(bus);
  bus.postBoardCard(pitch);
  bus.postBoardCard(critique);
  const replies = await Promise.all(["a", "b"].map(id => request({ ...base, type: "pitch", id, hop: -1 })));
  expect(replies.map(r => r.status).sort()).toEqual([201, 409]);
  expect(bus.boardCards().map(c => c.hop)).toEqual([1, 2, 3]);
});

it("streams only the sanitized board projection and restores its review after compaction", async () => {
  const { groupCards } = await import("@r2-t3/shared");
  const logPath = path();
  const bus = new StudioBus({ logPath });
  const counts: number[] = [];
  bus.subscribeMode(state => counts.push(state.board!.count));
  for (const card of groupCards("private-topic", base.at)) bus.postBoardCard(card);
  expect(counts).toEqual([1, 2]);
  expect(bus.snapshot().board?.projects[0]).toMatchObject({ reviewed: true, remaining: 1 });
  expect(JSON.stringify(bus.snapshot())).not.toContain("private-topic");
  bus.compact();
  expect(new StudioBus({ logPath }).snapshot().board).toEqual(bus.snapshot().board);
});
