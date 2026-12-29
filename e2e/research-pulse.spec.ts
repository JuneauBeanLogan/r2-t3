import { once } from "node:events";
import { expect, test } from "@playwright/test";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";

for (const width of [360, 390, 1280]) {
  test(`simulator research review and pitch at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    const unexpected: string[] = [];
    page.on("request", request => {
      if (request.method() !== "GET" || new URL(request.url()).origin !== "http://127.0.0.1:4194") {
        unexpected.push(request.method());
      }
    });
    await page.goto("http://127.0.0.1:4194/#talk");
    const open = page.getByRole("button", { name: /^Research Pulse/ });
    await open.click();
    const inbox = page.getByRole("dialog", { name: "Research Pulse" });
    await expect(inbox.getByRole("heading")).toHaveText("Multi-agent verification");
    expect(await inbox.evaluate(el => el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll("button,select")].every(node => {
        const rect = node.getBoundingClientRect();
        return rect.height >= 44 && rect.width >= 44;
      }))).toBe(true);
    await inbox.getByRole("button", { name: "Mark reviewed" }).click();
    await expect(inbox.getByRole("status")).toContainText("reviewed");
    const pitch = inbox.getByRole("button", { name: "Pitch to Studio Board" });
    await pitch.click();
    await expect(inbox.getByRole("status")).toHaveText("Pitched to Studio Board");
    await expect(pitch).toHaveCount(0);
    await inbox.getByRole("combobox").selectOption("1");
    await inbox.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(inbox.getByRole("status")).toContainText("dismissed");
    await inbox.getByRole("button", { name: "Close pulse" }).click();
    await expect(open).toContainText("1 unread");
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.evaluate(() => { location.hash = "office"; });
    const wall = page.getByRole("complementary", { name: "Shared Studio Board Wall" });
    await expect(wall).toContainText("1 card");
    await expect(wall.getByRole("status")).toContainText("Pitch");
    expect(unexpected).toEqual([]);
  });
}

test("live research exposes counts only and never requests the simulator feed", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  const server = startServer({ port: 38973, bus, readToken: "e2e-read", origins: ["http://127.0.0.1:4193"], webhook: {} });
  await once(server, "listening");
  const unexpected: string[] = [];
  page.on("request", r => {
    if (r.method() !== "GET" || r.url().includes("/api/research")) unexpected.push(r.method());
  });
  try {
    await page.goto("/");
    const pulse = page.getByRole("tabpanel", { name: "Activity" }).getByRole("region", { name: "Research Pulse" });
    await expect(pulse).toContainText("0 digests");
    await expect(pulse.locator("button, form, input, select, a")).toHaveCount(0);
    expect(unexpected).toEqual([]);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
});
