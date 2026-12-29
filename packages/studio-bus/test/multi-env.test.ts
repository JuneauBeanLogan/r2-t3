import { once } from "node:events";
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LabState } from "@r2-t3/shared";
import { expect, it, onTestFinished, vi } from "vitest";
import { mapMilestone } from "@r2-t3/t3-adapter";
import { startStudio } from "../src/runtime.ts";

const hosts = ["air", "fsd", "egghead", "rushbox", "slapshot", "zamboni"];
const at = "2026-12-28T10:00:00Z";
const name = "thread.needs_input";

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "r2-fleet-"));
  const localFetch = globalThis.fetch;
  const faults = new Set<string>();
  const empty = new Set<string>();
  const stalled = new Map<string, Promise<Response>>();
  const cursors = new Map<string, string | null>();
  const counts = new Map<string, number>();
  const unexpected: string[] = [];
  let studio: Awaited<ReturnType<typeof startStudio>> | undefined;

  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    const host = url.hostname.split(".")[0]!;
    const { id, method, params } = JSON.parse(String(init.body));
    if (new Headers(init.headers).get("authorization") !== "Bearer private-" + host) {
      unexpected.push("credential");
    }
    if (stalled.has(host)) return stalled.get(host);
    if (faults.has(host)) return new Response("private-upstream", { status: 503 });
    let result;
    if (method === "events/list") result = { events: [{ name, delivery: ["poll"] }] };
    else if (method === "events/poll" && params.name === name) {
      cursors.set(host, params.cursor);
      const count = counts.get(host) ?? 0;
      const start = params.cursor ? Number(params.cursor.split(".")[1]) : 0;
      const events = Array.from({ length: count - start }, (_, i) => ({
        eventId: "e" + (i + start), name, timestamp: at,
        data: {
          type: name, id: "id" + (i + start), occurredAt: at, threadId: "shared",
          requestId: "request" + (i + start), kind: "approval", actor: { type: "agent" },
        },
      }));
      result = { events, cursor: host + "." + count, hasMore: false, truncated: false, nextPollMs: 60000 };
    } else if (method === "tools/call" && params.name === "t3_thread_list") {
      const threads = empty.has(host) ? [] : [{
        threadId: "shared", title: "Title " + host, status: "running", updatedAt: at,
      }];
      result = { structuredContent: { threads, total: threads.length, nextCursor: null } };
    } else unexpected.push(method);
    return Response.json({ jsonrpc: "2.0", id, result });
  });
  async function stop() {
    if (!studio) return;
    const closed = once(studio.server, "close");
    studio.close();
    await closed;
    studio = undefined;
  }
  onTestFinished(async () => {
    await stop();
    vi.unstubAllGlobals();
    rmSync(dir, { recursive: true, force: true });
    expect(unexpected).toEqual([]);
  });
  async function start(order = hosts.slice(0, 3), maxEvents?: string, maxBytes?: number) {
    studio = await startStudio({
      STUDIO_BUS_MAX_JOURNAL_EVENTS: maxEvents, STUDIO_BUS_MAX_JOURNAL_BYTES: maxBytes?.toString(),
      STUDIO_BUS_PORT: "0", STUDIO_BUS_LOG: join(dir, "bus"), STUDIO_BUS_READ_TOKEN: "viewer",
      T3_SHOW_TITLES: "1",
      T3_MCP_ENVIRONMENTS: JSON.stringify(order.map(host => ({
        environmentId: host, label: host.toUpperCase(), url: "https://" + host + ".invalid/mcp", token: "private-" + host,
      }))),
    });
    return studio;
  }
  async function state(): Promise<LabState> {
    const port = (studio!.server.address() as AddressInfo).port;
    const response = await localFetch("http://127.0.0.1:" + port + "/api/state", {
      headers: { authorization: "Bearer viewer" },
    });
    const body = await response.text();
    expect(body).not.toMatch(/private-|\.invalid|shared/);
    return JSON.parse(body);
  }
  const probe = (...ids: string[]) => Promise.all(ids.map(id => studio!.adapters.get(id)!.probe()));
  return { start, stop, state, probe, faults, stalled, empty, cursors, counts, dir };
}

it("continues accepting milestones during a stalled discovery, then recovers independently", async () => {
  const f = fixture();
  let release!: (r: Response) => void;
  f.stalled.set("fsd", new Promise(resolve => { release = resolve; }));
  await f.start();
  expect(await f.probe("air", "egghead")).toEqual([true, true]);
  f.counts.set("air", 1);
  f.counts.set("egghead", 1);
  await f.probe("air", "egghead");
  const live = await f.state();
  expect(live.mode).toBe("t3-live");
  expect(live.environments?.map(h => h.status)).toEqual(["live", "degraded", "live"]);
  expect(live.milestones.map(m => m.environmentId).sort()).toEqual(["air", "egghead"]);
  expect(new Set(live.approvals.map(a => a.id)).size).toBe(2);
  release(new Response("private-error", { status: 503 }));
  expect(await f.probe("fsd")).toEqual([false]);
  expect((await f.state()).environments?.[1]?.lastError).toBe("Event discovery failed");
  f.stalled.clear();
  expect(await f.probe("fsd")).toEqual([true]);
  const recovered = await f.state();
  expect(recovered.environments?.[1]?.lastError).toBeUndefined();
  expect(recovered.agents.map(a => a.name).sort()).toEqual(["Title air", "Title egghead", "Title fsd"]);
});

it("retains stale rows and limits empty recovery lists and title eviction to their source", async () => {
  const f = fixture();
  await f.start();
  await f.probe("air", "fsd", "egghead");
  f.faults.add("air");
  await f.probe("air");
  expect((await f.state()).environments?.[0]).toMatchObject({ status: "stale", lastError: "Event polling failed" });
  expect((await f.state()).agents).toHaveLength(3);
  f.faults.clear();
  f.empty.add("air");
  await f.probe("air");
  expect((await f.state()).agents.map(a => a.name).sort()).toEqual(["Title egghead", "Title fsd"]);
  f.faults.add("air");
  await f.probe("air");
  f.faults.clear();
  f.empty.clear();
  await f.probe("air");
  expect((await f.state()).agents).toHaveLength(3);
});

it("replays a seeded six-host journal with independent cursors after reordering", async () => {
  const f = fixture();
  await f.start(hosts);
  await f.probe(...hosts);
  let seed = 42;
  for (let i = 0; i < 24; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const host = hosts[seed % hosts.length]!;
    f.counts.set(host, (f.counts.get(host) ?? 0) + 1);
    await f.probe(host);
  }
  const before = await f.state();
  expect(before.milestones).toHaveLength(24);
  expect(new Set(before.agents.map(a => a.id)).size).toBe(6);
  await f.stop();
  for (const file of readdirSync(f.dir)) {
    expect(readFileSync(join(f.dir, file), "utf8")).not.toMatch(/private-|Title |\.invalid/);
  }
  f.cursors.clear();
  await f.start([...hosts].reverse());
  await f.probe(...hosts);
  for (const host of hosts) expect(f.cursors.get(host)).toBe(host + "." + (f.counts.get(host) ?? 0));
  const after = await f.state();
  expect(after.milestones).toEqual(before.milestones);
  expect(after.agents).toEqual(before.agents);
  expect(after.approvals).toEqual(before.approvals);
  await f.stop();
  await f.start(["air"]);
  await f.probe("air");
  expect((await f.state()).agents.map(a => a.environmentId)).toEqual(["air"]);
});

it("resumes all six checkpoints and pending requests across repeated automatic compactions", async () => {
  const f = fixture();
  await f.start(hosts, "5");
  await f.probe(...hosts);
  for (const [i, host] of hosts.entries()) f.counts.set(host, i + 1);
  await f.probe(...hosts);
  const before = await f.state();
  expect(before.journal!.compactions).toBeGreaterThan(2);
  expect(before.approvals).toHaveLength(21);
  await f.stop();
  f.cursors.clear();
  await f.start([...hosts].reverse(), "5");
  await f.probe(...hosts);
  const after = await f.state();
  expect(after.historyGapAt).toBeUndefined();
  expect(after.agents).toEqual(before.agents);
  expect(after.approvals).toEqual(before.approvals);
  for (const [i, host] of hosts.entries()) expect(f.cursors.get(host)).toBe(host + "." + (i + 1));
});

it("soaks 2,000 interleaved requests through outages, three compactions and torn-tail recovery", async () => {
  // Drive every adapter explicitly. Backoff timers must not race the fault schedule.
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(at));
  onTestFinished(() => { vi.useRealTimers(); });
  const f = fixture();
  const budget = 4 * 1024 * 1024;
  const start = (order: string[]) => f.start(order, "10000", budget);
  let studio = await start(hosts);
  expect(await f.probe(...hosts)).toEqual(hosts.map(() => true));
  const journal = join(f.dir, readdirSync(f.dir).find(file => file.endsWith(".jsonl"))!);
  const diskBytes = () => readdirSync(f.dir).reduce((sum, file) => sum + statSync(join(f.dir, file)).size, 0);
  const committed = new Map(hosts.map(host => [host, 0]));
  const expected = new Map<string, string>();
  const compacted: number[] = [];
  let peak = 0;
  let outages = 0;

  function checkCursors() {
    for (const host of hosts) expect(f.cursors.get(host)).toBe(host + "." + committed.get(host));
  }

  async function restart(torn: boolean) {
    const before = studio.bus.snapshot();
    await f.stop();
    if (torn) appendFileSync(journal, '{"id":"incomplete","type":');
    f.cursors.clear();
    studio = await start([...hosts].reverse());
    expect(await f.probe(...hosts)).toEqual(hosts.map(() => true));
    checkCursors();
    const after = studio.bus.snapshot();
    expect(after.environments?.every(h => h.status === "live" && !h.historyGapAt)).toBe(true);
    expect(after.agents).toEqual(before.agents);
    expect(after.approvals).toEqual(before.approvals);
    expect(after.milestones).toEqual(before.milestones);
    expect(after.updatedAt).toBe(before.updatedAt);
  }

  for (let tick = 0; tick < 200; tick++) {
    for (let i = 0; i < 10; i++) {
      const host = hosts[(tick * 10 + i) % hosts.length]!;
      const index = f.counts.get(host) ?? 0;
      const request = mapMilestone({
        type: name, id: "id" + index, occurredAt: at, threadId: "shared",
        requestId: "request" + index, kind: "approval",
      }, at, { environmentId: host }).find(event => event.type === "approval.requested")!;
      expected.set(request.payload.approvalId, request.payload.agentId);
      f.counts.set(host, index + 1);
    }
    // Upstream events continue to accumulate while these two hosts are down.
    f.faults.clear();
    if (tick % 10 < 2) f.faults.add("fsd");
    if (tick % 10 >= 4 && tick % 10 < 7) f.faults.add("rushbox");
    if (tick % 10 === 0 || tick % 10 === 4) outages++;
    const results = await f.probe(...hosts);
    expect(results).toEqual(hosts.map(host => !f.faults.has(host)));
    expect(studio.bus.store.mode).toBe("t3-live");
    for (const host of hosts) {
      const offline = f.faults.has(host);
      expect(studio.bus.environments!.find(h => h.environmentId === host)?.status).toBe(offline ? "stale" : "live");
      if (offline) continue;
      expect(f.cursors.get(host)).toBe(host + "." + committed.get(host));
      committed.set(host, f.counts.get(host)!);
    }
    expect(studio.bus.store.approvals.size).toBe([...committed.values()].reduce((sum, count) => sum + count, 0));
    peak = Math.max(peak, diskBytes());
    if ((tick + 1) % 60 === 0) {
      const previous = statSync(journal).size;
      studio.bus.compact();
      compacted.push(statSync(journal).size);
      expect(compacted.at(-1)).toBeLessThan(previous);
      expect(studio.bus.journalHealth).toMatchObject({
        compactions: compacted.length, events: 0, recoveredTails: 0, compactionFailed: false,
      });
      await restart(false);
    }
  }

  await restart(true);
  const final = studio.bus.snapshot();
  expect(final.journal).toMatchObject({
    compactions: 4, recoveredTails: 1, events: 0, overBudget: false, compactionFailed: false,
  });
  expect(final.agents).toHaveLength(6);
  expect(final.milestones).toHaveLength(80);
  expect(final.approvals).toHaveLength(2000);
  expect(expected.size).toBe(2000);
  expect(new Map(final.approvals.filter(a => a.status === "pending").map(a => [a.id, a.agentId]))).toEqual(expected);
  expect(hosts.map(host => committed.get(host))).toEqual([334, 334, 333, 333, 333, 333]);
  expect(outages).toBe(40);
  expect(compacted).toHaveLength(3);
  expect(readdirSync(f.dir)).toHaveLength(7);
  expect(peak).toBeLessThan(budget);
  expect(diskBytes()).toBeLessThan(budget);
  await restart(false);
  expect(studio.bus.snapshot()).toEqual(final);
  console.log(JSON.stringify({ outages, compacted, peak, finalBytes: diskBytes(), pending: final.approvals.length }));
}, 30_000);

it("advances freshness only after a complete sync and preserves the previous time during outages", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => { vi.useRealTimers(); });
  vi.setSystemTime(new Date(at));
  const f = fixture();
  f.faults.add("fsd");
  const { bus } = await f.start(["air", "fsd"]);
  await f.probe("air", "fsd");
  const times = () => bus.snapshot().environments!.map(h => h.lastSyncAt);
  const first = new Date(at).toISOString();
  expect(times()).toEqual([first, undefined]);
  vi.setSystemTime(Date.parse(at) + 120000);
  f.faults.clear();
  f.faults.add("air");
  await f.probe("air", "fsd");
  const second = new Date().toISOString();
  expect(times()).toEqual([first, second]);
  vi.setSystemTime(Date.parse(at) + 180000);
  f.faults.clear();
  await f.probe("air", "fsd");
  expect(times()).toEqual([new Date().toISOString(), new Date().toISOString()]);
});
