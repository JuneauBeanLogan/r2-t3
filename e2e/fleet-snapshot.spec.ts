import { once } from "node:events";
import { expect, test } from "@playwright/test";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";
import { mapThreadSnapshot } from "../packages/t3-adapter/src/map.ts";
import { goToView } from "./views.ts";

test.use({ viewport: { width: 360, height: 800 }, reducedMotion: "reduce" });

for (const denied of [false, true]) {
  test(`360px fleet receipt via ${denied ? "manual selection" : "clipboard"}`, async ({ page }) => {
    const bus = new StudioBus({ mode: "t3-live" });
    bus.environments = ["Air", "FSD", "Egghead", "Rushbox", "Slapshot", "PrivateCanary"].map((label, i) => ({
      label, environmentId: "private-id-" + i, status: i === 0 ? "stale" : i === 1 ? "degraded" : "live",
      lastSyncAt: i === 1 ? undefined : new Date(Date.now() - 125000).toISOString(),
      lastError: "https://private.invalid/canary",
    }));
    const rows = mapThreadSnapshot({ threadId: "private-thread", status: "failed" }, "private-id-0");
    rows[0]!.payload.environmentId = "private-id-0";
    bus.reconcileThreads(rows, "private-id-0");
    const copied: string[] = [];
    const writes: string[] = [];
    page.on("request", req => { if (req.method() !== "GET") writes.push(req.method()); });
    await page.exposeFunction("receiveReceipt", (text: string) => { copied.push(text); });
    await page.addInitScript(blocked => {
      Object.defineProperty(navigator, "clipboard", { value: {
        async writeText(text: string) {
          if (blocked) throw new Error("Denied");
          await Reflect.get(window, "receiveReceipt")(text);
        },
      } });
    }, denied);
    const server = startServer({ port: 38973, bus, readToken: "e2e-read", origins: ["http://127.0.0.1:4193"], webhook: {} });
    await once(server, "listening");
    try {
      await page.goto("/");
      await expect(page.getByText("T3 · Read only", { exact: true })).toBeVisible();
      if (denied) await goToView(page, "Threads");
      const panel = page.getByRole("tabpanel", { name: denied ? "Threads" : "Activity" });
      const insights = panel.getByRole("region", { name: "Fleet insights" });
      await expect(insights).toContainText("4 live · 1 stale · 1 degraded");
      await expect(insights).toContainText("Air · 2m ago");
      await expect(insights).toContainText("FSD · never");
      const button = insights.getByRole("button", { name: "Copy sanitized fleet snapshot" });
      expect(await button.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      await button.tap();
      let json: string;
      if (denied) {
        const field = insights.getByRole("textbox", { name: "Select fleet receipt to copy" });
        await field.tap();
        json = await field.inputValue();
        expect(copied).toEqual([]);
      } else {
        await expect(insights.getByRole("status")).toHaveText("Fleet receipt copied");
        expect(copied).toHaveLength(1);
        json = copied[0]!;
      }
      expect(await insights.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(json).not.toMatch(/private|canary|https?:|e2e-read|t3-thread_/i);
      expect(JSON.parse(json).summary).toMatchObject({ failed: 1, live: 4, stale: 1, degraded: 1 });
      expect(writes).toEqual([]);
    } finally {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    }
  });
}
