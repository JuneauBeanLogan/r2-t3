import { once } from "node:events";
import type { Server } from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";
import { Simulator } from "../packages/studio-bus/src/simulator.ts";
import { mapMilestone, mapThreadSnapshot } from "../packages/t3-adapter/src/map.ts";
import { goToView, viewsButton } from "./views.ts";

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

const approval = {
  type: "thread.needs_input", id: "private-open", threadId: "private-id-0",
  kind: "approval", requestId: "private-approval", occurredAt: "2026-12-26T19:01:00Z",
} as const;

function trackWrites(page: Page) {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) writes.push(request.url());
  });
  return writes;
}

test("the Flow link opens over the read-only office without creating a T3 conversation", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  await serve(bus);
  const writes = trackWrites(page);
  await page.addInitScript(() => Object.defineProperty(window, "VideoEncoder", { value: undefined }));
  await page.goto("/#flow");
  const dialog = page.getByRole("dialog", { name: "Office projector" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /office short/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Try an idea" }).tap();
  await dialog.getByRole("button", { name: "Shape my prompt" }).tap();
  await expect(dialog.getByRole("textbox")).toHaveValue(/orange cat/);
  await dialog.getByRole("button", { name: "Make film" }).tap();
  const cinema = page.getByRole("dialog", { name: "Office cinema" });
  await expect(cinema.locator(".picture canvas")).toBeVisible();
  await expect(cinema.locator(".projection-guest")).toBeVisible();
  await expect(page.locator("[data-projectionist]")).toHaveCount(0);
  await cinema.getByRole("button", { name: "Back to office" }).tap();
  await expect(page.locator("#tab-office")).toHaveAttribute("aria-selected", "true");
  expect(writes).toEqual([]);
  expect(bus.snapshot().messages).toHaveLength(0);
});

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
  await goToView(page, "The Office");
  await expect(page.getByText("No threads yet. Start one in T3 Code.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Bots" })).toHaveCount(0);
  for (const [width, height] of [[320, 568], [1280, 780]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    await viewsButton(page).tap();
    await expect(page.getByRole("tab", { name: "Threads" })).toBeInViewport({ ratio: 1 });
    await viewsButton(page).tap();
  }
});

test("read-only activity and filtered threads retain their place across tabs", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  const rows = threads();
  bus.reconcileThreads(rows);
  await serve(bus);
  const writes = trackWrites(page);
  await page.goto("/");
  await expect(page.getByText("T3 · Read only", { exact: true })).toBeVisible();
  const activity = page.getByRole("tabpanel", { name: "Activity" });
  await expect(activity.getByRole("heading", { name: "Needs attention 1" })).toBeVisible();
  bus.publishBatch(mapMilestone(approval, undefined, { environmentId: "test" }));
  await expect(activity.getByRole("heading", { name: "Needs attention 2" })).toBeVisible();
  const card = activity.locator("details").filter({ hasText: "Awaiting approval" });
  await expect(card.locator("summary")).toContainText(rows[0]!.payload.name!);
  await card.locator("summary").tap();
  const history = card.getByRole("list", { name: "Recent events" });
  await expect(history).toContainText("Thread needs approval");
  await expect(page.getByRole("button", { name: /Approve|Deny|Pause|Nudge|Send/ })).toHaveCount(0);

  const list = page.getByRole("tabpanel", { name: "Threads" });
  await goToView(page, "Threads");
  const entries = list.locator("summary");
  await expect(entries).toHaveCount(30);
  await list.getByRole("button", { name: /Show more/ }).tap();
  await expect(entries).toHaveCount(32);
  const search = list.getByRole("searchbox");
  await search.fill("Anthropic");
  await search.press("Enter");
  await expect(search).not.toBeFocused();
  await list.getByRole("checkbox").check();
  await expect(list.getByRole("heading")).toContainText("1 of 32");
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText(rows[0]!.payload.name!);
  await entries.tap();
  const context = list.getByText("Review the request in T3 Code.", { exact: true });
  await expect(context).toBeVisible();
  await goToView(page, "The Office");
  await page.getByRole("button", { name: "Threads", exact: true }).tap();
  await expect(search).toHaveValue("Anthropic");
  await expect(list.getByRole("checkbox")).toBeChecked();
  await expect(context).toBeVisible();
  await goToView(page, "Activity");
  await expect(history).toBeVisible();
  await goToView(page, "Threads");
  await expect(page.locator("body")).not.toContainText(/private-id|Private thread|private-approval/);

  bus.publishBatch(mapMilestone({
    ...approval, id: "private-close", type: "thread.input_resolved", resolution: "resolved",
    occurredAt: "2026-12-26T19:02:00Z",
  }, undefined, { environmentId: "test" }));
  await expect(list.getByText("No matching threads or workflows.")).toBeVisible();
  await expect(list.getByRole("heading")).toContainText("0 of 32");
  await list.getByRole("button", { name: "Clear filters" }).tap();
  await expect(search).toHaveValue("");
  await expect(list.getByRole("checkbox")).not.toBeChecked();
  await expect(entries).toHaveCount(30);
  expect(writes).toEqual([]);
});

test("a thread outside the first four can be followed as its status changes", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  const rows = threads();
  const target = rows[24]!.payload.name!;
  bus.reconcileThreads(rows);
  await serve(bus);
  const writes = trackWrites(page);
  await page.goto("/#threads");
  const list = page.getByRole("tabpanel", { name: "Threads" });
  await list.getByRole("searchbox").fill(target);
  await list.locator("summary").tap();
  await list.getByRole("button", { name: "Watch in The Office" }).tap();
  const office = page.getByRole("tabpanel", { name: "The Office" });
  const report = office.getByRole("status");
  const actor = office.locator(".walker[data-following]");
  await expect(report).toContainText(target);
  await expect(actor).toHaveAccessibleName(`${target}: Running`);
  await expect(actor).toHaveAttribute("data-zone", "desk");
  const slot = await actor.getAttribute("data-bot");
  bus.publishBatch(mapMilestone({ ...approval, threadId: "private-id-24" }, undefined, { environmentId: "test" }));
  await expect(report).toContainText("Needs approval");
  await expect(actor).toHaveAttribute("data-zone", "table");
  await expect(actor).toHaveAttribute("data-bot", slot!);
  await goToView(page, "Threads");
  await expect(list.getByRole("searchbox")).toHaveValue(target);
  await goToView(page, "The Office");
  await expect(actor).toHaveAccessibleName(`${target}: Needs approval`);
  bus.setMode("t3-degraded");
  await expect(report).toContainText("Updates interrupted");
  await expect(office.locator(".room")).toHaveAttribute("data-paused", "true");
  bus.setMode("t3-live");
  await office.getByRole("button", { name: "Unpin" }).tap();
  await expect(actor).toHaveCount(0);
  await expect(office.getByRole("status")).toContainText("Requests come first");
  expect(writes).toEqual([]);
});

test("the four-seat T3 office follows a selected thread, never a replacement in its seat", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  const rows = threads();
  const name = rows[0]!.payload.name!;
  bus.reconcileThreads(rows);
  await serve(bus);
  const writes = trackWrites(page);
  await page.goto("/#office");
  const office = page.getByRole("tabpanel", { name: "The Office" });
  const roster = office.getByRole("group", { name: "Bots" }).getByRole("button");
  await expect(office.getByText("Showing 4 of 32. Requests come first.")).toBeVisible();
  await expect(roster).toHaveCount(4);
  await expect(roster.first()).toHaveAccessibleName(rows[1]!.payload.name!);
  await office.getByRole("button", { name: `${name}: Running` }).tap();
  const detail = page.getByRole("dialog", { name });
  await expect(detail.getByText("Running", { exact: true })).toBeVisible();

  // A new request promotes the inspected thread ahead of the blocked one.
  bus.publishBatch(mapMilestone(approval, undefined, { environmentId: "test" }));
  await expect(detail.getByText("Needs approval", { exact: true })).toBeVisible();
  await expect(detail.getByRole("button")).toHaveCount(1);
  await expect(detail.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(detail.getByRole("textbox")).toHaveCount(0);
  bus.setMode("t3-degraded");
  await expect(detail.getByText(/Updates interrupted/)).toBeVisible();
  bus.setMode("t3-live");
  await expect(detail.getByText("Review and respond in T3 Code.")).toBeVisible();
  await detail.getByRole("button", { name: "Close" }).tap();
  await expect(roster.first()).toHaveAccessibleName(name);

  await roster.first().tap();
  await expect(detail).toBeVisible();
  bus.reconcileThreads(rows.slice(1));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(roster).toHaveCount(4);
  await expect(office).not.toContainText(name);
  // Restoring the thread must not reopen an inspector that has already closed.
  bus.reconcileThreads(rows);
  await expect(page.getByText("Showing 4 of 32. Requests come first.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(office).not.toContainText(/private-id|Private thread|private-approval/);
  expect(writes).toEqual([]);
});

test("degradation and a dropped stream preserve the last live snapshot until recovery", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  const [first] = threads();
  bus.reconcileThreads([first!]);
  await serve(bus);
  await page.goto("/#threads");
  const list = page.getByRole("tabpanel", { name: "Threads" });
  await expect(page.getByText("T3 · Read only", { exact: true })).toBeVisible();
  await list.locator("summary").tap();
  bus.setMode("t3-degraded");
  await expect(page.getByText("T3 · Stale", { exact: true })).toBeVisible();
  await expect(list.getByText(/may be out of date/)).toBeVisible();
  await closeServer();
  await expect(page.getByText("Reconnecting", { exact: true })).toBeVisible();
  await expect(list.getByText(first!.payload.name!)).toBeVisible();
  await expect(page.getByRole("tab", { name: "Talk to R2-T3", includeHidden: true })).toHaveCount(0);
  bus.publishBatch(mapMilestone(approval, undefined, { environmentId: "test" }));
  bus.setMode("t3-live");
  await serve(bus);
  await expect(page.getByText("T3 · Read only", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(list.locator("details[open]")).toContainText("Awaiting approval");
  await expect(list.getByText("Review the request in T3 Code.", { exact: true })).toBeVisible();
});

test("labeled simulator supports thumb controls, keyboard tabs, and a nudge", async ({ page }) => {
  const bus = new StudioBus();
  const simulator = new Simulator(bus);
  simulator.start();
  simulator.stop();
  await serve(bus);
  await page.goto("/");
  await expect(page.getByText("Simulator", { exact: true })).toBeVisible();
  const views = viewsButton(page);
  await views.press("Enter");
  const office = page.getByRole("tab", { name: "The Office" });
  const talk = page.getByRole("tab", { name: "Talk to R2-T3" });
  await expect(office).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab")).toHaveCount(2);
  await office.press("ArrowRight");
  await expect(talk).toBeFocused();
  await talk.press("Enter");
  const draft = page.getByRole("textbox");
  const example = "Dot, plan the next release";
  await page.getByRole("button", { name: example }).tap();
  await expect(draft).toHaveValue(example);
  await expect(draft).toBeFocused();
  expect(bus.store.messages.some((entry) => entry.from === "operator")).toBe(false);
  await draft.fill("");
  await views.press("Enter");
  await talk.press("ArrowLeft");
  await expect(office).toBeFocused();
  await office.press("Enter");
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

test("simulator outage preserves editable drafts without submitting stale actions", async ({ page }) => {
  const bus = new StudioBus();
  const simulator = new Simulator(bus);
  simulator.start();
  simulator.stop();
  bus.publish({
    type: "approval.requested",
    source: "simulator",
    payload: {
      approvalId: "demo-request", agentId: "grok-bot", stationId: "computer-rig",
      title: "Approve the example", detail: "A simulated request", command: "demo",
    },
  });
  await serve(bus);
  const writes = trackWrites(page);
  await page.goto("/#talk");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const draft = page.getByRole("textbox");
  const log = page.getByRole("log");
  await expect(button("Simulator")).toBeVisible();
  await draft.fill("Dot, plan the next release");
  await expect(button("Assign")).toBeEnabled();
  await expect(button("Approve")).toBeEnabled();
  expect(await log.getByText(/Studio Bus/).count()).toBe(0);

  await closeServer();
  await expect(button("Reconnecting")).toBeVisible();
  await expect(log.getByText(/The Studio Bus disconnected/)).toHaveCount(1);
  await expect(draft).toHaveValue("Dot, plan the next release");
  for (const name of ["Send", "Assign", "Approve", "Deny"]) await expect(button(name)).toBeDisabled();
  const revised = "Dot, plan the next sprint";
  await draft.fill(revised);
  await draft.press("Enter");
  await expect(draft).toHaveValue(revised);
  await expect(page.locator(".message.you")).toHaveCount(0);

  await serve(bus);
  await expect(button("Simulator")).toBeVisible({ timeout: 15_000 });
  await expect(log.getByText(/The Studio Bus simulator is back/)).toHaveCount(1);
  await expect(log.getByText(/The Studio Bus disconnected/)).toHaveCount(1);
  await expect(draft).toHaveValue(revised);
  for (const name of ["Send", "Assign", "Approve", "Deny"]) await expect(button(name)).toBeEnabled();
  expect(writes).toEqual([]);
  await button("Assign").tap();
  await expect.poll(() => bus.store.messages.filter((entry) => entry.from === "operator")).toHaveLength(1);
  await expect(draft).toHaveValue("");
  expect(writes).toHaveLength(1);
});

test("Talk refuses guesses and rechecks the surviving assignment after a correction", async ({ page }) => {
  const bus = new StudioBus();
  const simulator = new Simulator(bus);
  simulator.start();
  simulator.stop();
  await serve(bus);
  const writes = trackWrites(page);
  await page.goto("/#talk");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const draft = page.getByRole("textbox");
  const log = page.getByRole("log");
  await expect(button("Simulator")).toBeVisible();
  await draft.fill("Can you make a playlist on Spotify?");
  await expect(button("Assign")).toHaveCount(0);
  await draft.press("Enter");
  await expect(log.getByText(/No connected bot handles Spotify/)).toBeVisible();
  await draft.fill("Dot, frobnicate wibble");
  await button("Send").tap();
  await expect(log.getByText(/couldn’t parse that. Nothing sent/)).toBeVisible();
  await draft.fill("Muse review the homepage. Dot review the report.");
  await expect(page.getByRole("heading", { name: "Draft · Simulator" })).toBeVisible();
  await page.getByRole("button", { name: /Step 1: Review the homepage/ }).tap();
  await draft.fill("Dot review the report.");
  await expect(button("Assign")).toBeDisabled();
  await expect(button("Send")).toBeDisabled();
  await expect(page.getByText(/Assignment changed/)).toBeVisible();
  await draft.press("Enter");
  await expect(draft).toHaveValue("Dot review the report.");
  expect(writes).toEqual([]);
  await button("I’ve reviewed it").tap();
  await expect(button("Dot on step 1. Change bot")).toBeVisible();
  await button("Put the whiteboard away").tap();
  await expect(button("Send")).toBeDisabled();
  await draft.press("Enter");
  await expect(draft).toHaveValue("Dot review the report.");
  await button("Review draft").tap();
  await expect(button("Dot on step 1. Change bot")).toBeVisible();
  expect(writes).toEqual([]);
  await button("Assign").tap();
  await expect.poll(() => bus.store.messages.filter((entry) => entry.from === "operator").length).toBe(1);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toContain("/agents/dot/nudge");
});

test("a partial rehearsal never retries or wakes a paused recipient", async ({ page }) => {
  const bus = new StudioBus();
  const simulator = new Simulator(bus);
  simulator.start();
  simulator.stop();
  bus.publish({ type: "agent.state", source: "simulator", agentId: "muse", kind: "muse",
    stationId: "code-bench", status: "paused" });
  await serve(bus);
  const writes = trackWrites(page);
  await page.goto("/#talk");
  await expect(page.getByRole("button", { name: "Simulator", exact: true })).toBeVisible();
  await page.getByRole("textbox").fill("Muse review the homepage. Dot review the report.");
  await page.getByRole("button", { name: "Assign", exact: true }).tap();
  await expect(page.getByRole("log").getByText(/Muse didn’t get/)).toBeVisible();
  expect(bus.store.agents.get("muse")?.status).toBe("paused");
  expect(bus.store.messages.filter((entry) => entry.from === "operator")).toMatchObject([{ agentId: "dot" }]);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toContain("/agents/dot/nudge");
});
