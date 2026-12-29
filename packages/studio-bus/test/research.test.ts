import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changeResearch, researchExamples, researchUrl, type ResearchDigest } from "@r2-t3/shared";
import { expect, it, onTestFinished } from "vitest";
import { StudioBus } from "../src/bus.ts";
import { startServer } from "../src/server.ts";

const input = { title: "private title", takeaway: "private takeaway", category: "agents",
  url: "https://GitHub.com:443/a/b?utm_medium=x&z=2&T=10&a=1&s=secret#token" };
const canonical = "https://github.com/a/b?a=1&z=2";

it("normalizes host, query order and tracking keys without fetching", () => {
  expect(researchUrl(input.url).href).toBe(canonical);
  expect(researchUrl(canonical).href).toBe(canonical);
});

it.each(["javascript:alert(1)", "http://github.com", "file:///tmp", "https://localhost",
  "https://127.1", "https://169.254.169.254", "https://10.0.0.2", "https://[::1]",
  "https://[fc00::1]", "https://2130706433", "https://github.com.evil.test",
  "https://user:pass@github.com", "https://@github.com", "https://github.com:8080",
  "https://github.com\\@evil.test", "https://github.com/" + "x".repeat(2048)])("rejects unsafe source %#", url => {
  expect(() => researchUrl(url)).toThrow(/URL/);
});

it("bounds the inbox and rejects invalid categories and oversized fields", () => {
  let items: ResearchDigest[] = [];
  const at = new Date(0).toISOString();
  for (let i = 0; i < 128; i++) {
    items = changeResearch(items, String(i), "add", at, { ...input, url: "https://arxiv.org/" + i }).items;
  }
  expect(() => changeResearch(items, "more", "add", at, input)).toThrow(/full/);
  for (const bad of [{ title: "x".repeat(161) }, { takeaway: "" }, { category: "__proto__" }]) {
    expect(() => changeResearch([], "bad", "add", at, { ...input, ...bad })).toThrow();
  }
});

async function serve(bus: StudioBus) {
  const server = startServer({ bus, port: 0, writeToken: "writer", webhook: {} });
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  const endpoint = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/research/digests";
  return (suffix: string, body?: unknown) => fetch(endpoint + suffix, {
    method: body ? "POST" : "GET", body: JSON.stringify(body),
    headers: { authorization: "Bearer writer", "content-type": "application/json" },
  });
}

it("commits one pitch with the canonical URL across journal replay and compaction", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pulse-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const logPath = join(dir, "log");
  const bus = new StudioBus({ logPath });
  const request = await serve(bus);
  const created = await request("", input);
  expect(created.status).toBe(201);
  const { digest } = await created.json();
  expect(digest).toMatchObject({ canonicalUrl: canonical, domain: "github.com", status: "new" });
  expect((await request("", { ...input, url: canonical })).status).toBe(409);
  const path = "/" + digest.id;
  expect((await request(path + "/status", { status: "pitched" })).status).toBe(400);
  expect((await request(path + "/status", { status: "reviewed" })).status).toBe(200);
  expect((await request(path + "/pitch", {})).status).toBe(201);
  expect((await request(path + "/pitch", {})).status).toBe(409);
  expect((await request(path + "/status", { status: "dismissed" })).status).toBe(409);
  expect(await (await request("")).json()).toEqual({ digests: bus.researchDigests() });
  for (const compact of [false, true]) {
    if (compact) bus.compact();
    const copy = new StudioBus({ logPath });
    expect(copy.boardCards()).toMatchObject([{ type: "pitch", url: canonical, hop: 1 }]);
    expect(copy.researchDigests()).toEqual([{ ...digest, status: "pitched" }]);
    expect(copy.snapshot().researchPulse).toMatchObject({ total: 1, unread: 0, pitched: 1, categories: { agents: 1 } });
    expect(JSON.stringify(copy.snapshot())).not.toMatch(/github|private|secret|token/);
  }
});

it("keeps the digest open when the board rejects its artifact", () => {
  const bus = new StudioBus();
  const { digest } = bus.updateResearch("add", undefined, input);
  const { card } = changeResearch([digest], digest.id, "pitch", digest.observedAt);
  bus.postBoardCard({ ...card, id: "prior" });
  expect(() => bus.updateResearch("pitch", digest.id)).toThrow(/Duplicate pitch URL/);
  expect(bus.researchDigests()).toEqual([digest]);
});

it("closes dismissed examples without creating a card", () => {
  const items = researchExamples();
  const id = items[0]!.id;
  const at = items[0]!.observedAt;
  const result = changeResearch(items, id, "dismissed", at);
  expect(result.card).toBeUndefined();
  expect(() => changeResearch(result.items, id, "pitch", at)).toThrow(/closed/);
});

it.each(["t3-live", "t3-degraded"] as const)("blocks every research route in %s", async mode => {
  const bus = new StudioBus({ mode });
  const request = await serve(bus);
  for (const response of [await request(""), await request("", input), await request("/one/pitch", {}),
    await request("/one/status", { status: "reviewed" })]) {
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "T3 is read-only" });
  }
  expect(bus.boardCards()).toEqual([]);
});
