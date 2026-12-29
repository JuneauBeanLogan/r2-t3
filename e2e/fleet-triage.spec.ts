import { once } from "node:events";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";
import { mapMilestone, mapThreadSnapshot } from "../packages/t3-adapter/src/map.ts";
import { goToView } from "./views.ts";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const labels = ["Air", "FSD", "Egghead", "Rushbox", "Slapshot", "Zamboni"];
const updatedAt = "2026-12-29T00:00:00Z";
const threadId = "private-source-id";

// Use the CI dev proxy and real snapshot stream. Only the fleet and disk
// conditions are synthetic. No MCP client or writable bus credential is needed.
class FleetBus extends StudioBus {
  override snapshot() {
    const state = super.snapshot();
    state.journal = {
      bytes: 1024, events: 2, compactions: 3, recoveredTails: 1,
      overBudget: true, compactionFailed: false,
    };
    return state;
  }
}

async function withFleet(page: Page, run: (airId: string) => Promise<void>) {
  const bus = new FleetBus({ mode: "t3-live" });
  bus.environments = labels.map(label => ({
    label, environmentId: label,
    status: label === "Egghead" ? "degraded" : label === "Rushbox" ? "stale" : "live",
    lastError: label === "Egghead" ? "https://private.invalid/mcp Bearer synthetic-canary" : undefined,
  }));
  for (const environmentId of labels) {
    if (environmentId === "Egghead") continue;
    const rows = mapThreadSnapshot({ threadId, updatedAt, status: environmentId === "FSD" ? "failed" : "running" }, environmentId);
    for (const row of rows) row.payload.environmentId = environmentId;
    bus.reconcileThreads(rows, environmentId);
  }
  for (const environmentId of ["Air", "Slapshot"]) {
    const common = { threadId, id: "private-event", occurredAt: "2026-12-29T00:01:00Z" };
    const events = mapMilestone(environmentId === "Air"
      ? { ...common, type: "thread.needs_input", kind: "approval", requestId: "private-request" }
      : { ...common, type: "thread.run_settled", outcome: "completed" }, undefined, { environmentId });
    for (const event of events) {
      if (event.type === "agent.state" || event.type === "thread.milestone") event.payload.environmentId = environmentId;
    }
    bus.publishBatch(events);
  }
  const writes: string[] = [];
  page.on("request", request => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) writes.push(request.method());
  });
  const server = startServer({
    port: 38973, bus, readToken: "e2e-read", origins: ["http://127.0.0.1:4193"], webhook: {},
  });
  await once(server, "listening");
  try {
    await page.goto("/");
    await expect(page.getByText("T3 · Read only", { exact: true })).toBeVisible();
    await run(bus.snapshot().agents.find(a => a.environmentId === "Air")!.id);
    await expect(page.locator("body")).not.toContainText(/private-|private\.invalid|synthetic-canary|Bearer |e2e-read/);
    await expect(page.getByRole("button", { name: /^(Approve|Deny|Nudge|Send|Stop|Launch)\b/i })).toHaveCount(0);
    expect(writes).toEqual([]);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
}

function pill(panel: Locator, label: string) {
  return panel.getByRole("group", { name: "Filter by host" }).getByRole("button", { name: new RegExp("^" + label) });
}

async function warnings(panel: Locator) {
  const notice = panel.locator(".triage-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Egghead · degraded");
  await expect(notice).toContainText("Rushbox · stale");
  await expect(notice).toContainText("exceeds its storage budget");
  await expect(notice).toContainText("damaged tail");
}

test("phone activity filters healthy events without hiding fleet and disk alerts", async ({ page }) => {
  await withFleet(page, async () => {
    const panel = page.getByRole("tabpanel", { name: "Activity" });
    await warnings(panel);
    for (const [i, label] of ["All", ...labels].entries()) {
      const button = pill(panel, label);
      await expect(button.locator("b")).toHaveText(String([6, 1, 1, 1, 1, 0, 0][i]));
      expect(await button.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
    await expect(pill(panel, "Air").locator("i")).toHaveAttribute("data-health", "live");
    await expect(pill(panel, "Egghead").locator("i")).toHaveAttribute("data-health", "degraded");
    await expect(pill(panel, "Rushbox").locator("i")).toHaveAttribute("data-health", "stale");
    const feed = panel.locator(".live-content > .live-list > .event-line");
    await expect(feed).toHaveCount(2);
    await pill(panel, "Slapshot").tap();
    await expect(pill(panel, "Slapshot")).toHaveAttribute("aria-pressed", "true");
    await expect(feed).toHaveCount(1);
    await expect(feed).toContainText("Thread turn completed");
    await warnings(panel);
    await pill(panel, "All").tap();
    await panel.getByRole("button", { name: "Needs attention", exact: true }).tap();
    await expect(feed).toHaveCount(1);
    await expect(feed).toContainText("Thread needs approval");
  });
});

test("phone thread triage copies only an opaque reference and never sends a command", async ({ page }) => {
  const copied: string[] = [];
  await page.exposeFunction("captureReference", (value: string) => { copied.push(value); });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: (text: string) => Reflect.get(window, "captureReference")(text) } });
  });
  await withFleet(page, async airId => {
    await goToView(page, "Threads");
    const panel = page.getByRole("tabpanel", { name: "Threads" });
    const rows = panel.locator("summary");
    await expect(rows).toHaveCount(5);
    const only = panel.getByRole("button", { name: "Needs attention", exact: true });
    await only.tap();
    await expect(only).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: "Blocked" })).toHaveCount(1);
    await pill(panel, "Air").tap();
    await warnings(panel);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Awaiting approval");
    await rows.tap();
    await panel.getByRole("button", { name: "Copy thread reference" }).tap();
    await expect(panel.getByText("Copied", { exact: true })).toBeVisible();
    expect(copied).toEqual(["t3-thread://" + airId.replace(/^t3-thread_/, "")]);
    expect(copied[0]).toMatch(/^t3-thread:\/\/[a-f0-9]{32}$/);
    await panel.getByRole("button", { name: "Clear filters" }).tap();
    await expect(rows).toHaveCount(5);
  });
});
