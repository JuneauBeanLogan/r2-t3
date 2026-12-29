import { once } from "node:events";
import { expect, test } from "@playwright/test";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";
import { mapMilestone } from "../packages/t3-adapter/src/map.ts";

for (const width of [360, 390, 1280]) {
  test(`read-only Ops Efficiency at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    const bus = new StudioBus({ mode: "t3-live" });
    bus.environments = ["Air", "FSD", "Egghead", "Rushbox", "Slapshot", "private"].map(label =>
      ({ label, environmentId: label, status: label === "Air" ? "degraded" : "live" }));
    for (const i of [0, 1]) {
      const events = mapMilestone({ id: String(i), threadId: "private", type: "thread.run_settled",
        outcome: "failed", occurredAt: new Date(i * 5000).toISOString() }, undefined, { environmentId: "Air" });
      for (const event of events) {
        if (event.type === "agent.state" || event.type === "thread.milestone") event.payload.environmentId = "Air";
      }
      bus.publishBatch(events);
    }
    const writes: string[] = [];
    page.on("request", r => { if (r.method() !== "GET") writes.push(r.method()); });
    const server = startServer({ port: 38973, bus, readToken: "e2e-read", origins: ["http://127.0.0.1:4193"], webhook: {} });
    await once(server, "listening");
    try {
      await page.goto("/");
      const card = page.getByRole("tabpanel", { name: "Activity" }).getByRole("region", { name: "Ops Efficiency" });
      await expect(card).toContainText("Air · 5.0s / 5.0s");
      await expect(card).toContainText("Pause retries");
      await expect(card).not.toContainText("private");
      await expect(card.locator("button,input,form")).toHaveCount(0);
      expect(await card.evaluate(el => [el, ...el.querySelectorAll("ol,li")].every(node =>
        node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
      expect(writes).toEqual([]);
    } finally {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    }
  });
}
