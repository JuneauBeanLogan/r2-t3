import { once } from "node:events";
import type { Server } from "node:http";
import { expect, test } from "@playwright/test";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";
import { Simulator } from "../packages/studio-bus/src/simulator.ts";
import { mapMilestone, mapThreadSnapshot } from "../packages/t3-adapter/src/map.ts";

let server: Server | undefined;
async function serve(bus: StudioBus) {
  server = startServer({
    port: 38973, bus, readToken: "e2e-read", writeToken: "e2e-write",
    origins: ["http://127.0.0.1:4193"], webhook: {},
  });
  await once(server, "listening");
}

async function closeServer() {
  if (!server) return;
  const done = once(server, "close");
  server.close();
  server.closeAllConnections();
  await done;
  server = undefined;
}

test.afterEach(closeServer);

test("the local proxy checks the caller before adding bus credentials", async ({ request }) => {
  const bus = new StudioBus();
  await serve(bus);
  const data = { type: "agent.message", agentId: "dot", text: "test", source: "studio-bus" };
  const origin = "http://127.0.0.1:4193";
  expect((await request.get("/api/state")).ok()).toBe(true);
  for (const headers of [
    { origin: "https://other.example" },
    { origin, "sec-fetch-site": "cross-site" },
    { origin, "content-type": "text/plain" },
    {},
  ] as Record<string, string>[]) {
    expect((await request.post("/api/ingest", { headers, data })).ok()).toBe(false);
  }
  expect(bus.snapshot().messages).toHaveLength(0);
  expect((await request.post("/api/ingest", { headers: { origin }, data })).status()).toBe(202);
  expect(bus.snapshot().messages).toHaveLength(1);
});

function threads() {
  return Array.from({ length: 32 }, (_, i) => mapThreadSnapshot({
    threadId: "private-id-" + i,
    title: "Private thread " + i,
    updatedAt: "2026-12-26T19:00:00Z",
    status: i === 1 ? "failed" : "running",
    model: i === 0 ? "claude-sonnet" : "gpt-5",
  }, "test")[0]!);
}

test("an empty T3 workspace distinguishes a successful first sync from an outage", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-degraded" });
  await serve(bus);
  await page.goto("/");
  await expect(page).toHaveTitle("R2-T3: One Step Closer to JARVIS");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("R2-T3: One Step Closer to JARVIS");
  await expect(page.getByRole("heading", { name: "Waiting for T3 Code" })).toBeVisible();
  bus.setMode("t3-live");
  await expect(page.getByRole("heading", { name: "Connected to T3 Code" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  for (const [width, height] of [[320, 568], [1280, 780]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("tab", { name: "Threads" })).toBeInViewport({ ratio: 1 });
  }
});

test("read-only activity and thread search follow the same waiting agent", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  const rows = threads();
  bus.reconcileThreads(rows);
  await serve(bus);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") writes.push(request.url());
  });
  await page.goto("/");
  await expect(page.getByText("T3 · Read only", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs attention 1" })).toBeVisible();
  const request = {
    type: "thread.needs_input", id: "private-open", threadId: "private-id-0",
    kind: "approval", requestId: "private-approval", occurredAt: "2026-12-26T19:01:00Z",
  } as const;
  bus.publishBatch(mapMilestone(request, request.occurredAt, { environmentId: "test" }));
  await expect(page.getByRole("heading", { name: "Needs attention 2" })).toBeVisible();
  await expect(page.getByText("Awaiting approval")).toBeVisible();
  await expect(page.getByRole("button", { name: /Approve|Deny|Pause|Nudge|Send/ })).toHaveCount(0);

  await page.getByRole("tab", { name: "Threads" }).click();
  await expect(page.getByRole("button", { name: /Show more/ })).toBeVisible();
  await page.getByRole("button", { name: /Show more/ }).click();
  await expect(page.locator("summary")).toHaveCount(32);
  await page.getByRole("searchbox").fill("Anthropic");
  await page.getByRole("checkbox").check();
  await expect(page.locator("summary")).toHaveCount(1);
  await page.locator("summary").click();
  await expect(page.getByText("Review the request in T3 Code.", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/private-id|Private thread|private-approval/);

  bus.publishBatch(mapMilestone({
    ...request, id: "private-close", type: "thread.input_resolved", resolution: "resolved",
    occurredAt: "2026-12-26T19:02:00Z",
  }, undefined, { environmentId: "test" }));
  await expect(page.getByText("No matching threads or workflows.")).toBeVisible();
  expect(writes).toEqual([]);
});

test("degradation and a dropped stream preserve the last live snapshot until recovery", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  const [first] = threads();
  bus.reconcileThreads([first!]);
  await serve(bus);
  await page.goto("/#threads");
  await expect(page.getByText("T3 · Read only", { exact: true })).toBeVisible();
  bus.setMode("t3-degraded");
  await expect(page.getByText("T3 · Stale", { exact: true })).toBeVisible();
  await expect(page.getByText(/may be out of date/)).toBeVisible();
  await closeServer();
  await expect(page.getByText("Reconnecting", { exact: true })).toBeVisible();
  await expect(page.getByText(first!.payload.name!)).toBeVisible();
  await expect(page.getByRole("tab", { name: "Talk to R2-T3" })).toHaveCount(0);
  bus.setMode("t3-live");
  await serve(bus);
  await expect(page.getByText("T3 · Read only", { exact: true })).toBeVisible({ timeout: 15_000 });
});

test("labeled simulator supports thumb controls, keyboard tabs, and a nudge", async ({ page }) => {
  const bus = new StudioBus();
  const simulator = new Simulator(bus);
  simulator.start();
  simulator.stop();
  await serve(bus);
  await page.goto("/");
  await expect(page.getByText("Simulator", { exact: true })).toBeVisible();
  const draft = page.getByRole("textbox");
  const example = "Dot, plan the next release";
  await page.getByRole("button", { name: example }).tap();
  await expect(draft).toHaveValue(example);
  await expect(draft).toBeFocused();
  expect(bus.store.messages.some((entry) => entry.from === "operator")).toBe(false);
  await draft.fill("");
  await page.getByRole("tab", { name: "Talk to R2-T3" }).press("ArrowRight");
  const office = page.getByRole("tab", { name: "The Office" });
  await expect(office).toBeFocused();
  const dot = page.getByRole("group", { name: "Bots" }).getByRole("button", { name: "Dot" });
  await dot.tap();
  const dialog = page.getByRole("dialog", { name: "Dot" });
  await dialog.getByRole("button", { name: "Pause" }).tap();
  await dialog.getByRole("button", { name: "Resume" }).tap();
  await dialog.getByRole("textbox").fill("Check the release plan");
  await dialog.getByRole("button", { name: "Nudge" }).tap();
  await expect.poll(() => bus.store.agents.get("dot")?.task).toBe("Check the release plan");
  expect(bus.store.messages.filter((entry) => entry.from === "operator")).toHaveLength(1);
});
