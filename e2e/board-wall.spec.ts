import { once } from "node:events";
import { expect, test } from "@playwright/test";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";
import { mapThreadSnapshot } from "../packages/t3-adapter/src/map.ts";

test.use({ viewport: { width: 1280, height: 800 }, isMobile: false });
const name = "Shared Studio Board Wall";

test("desktop pairs two simulator families and keeps the phone scene clear", async ({ page }) => {
  await page.goto("http://127.0.0.1:4194/#office");
  const wall = page.getByRole("complementary", { name });
  await wall.getByRole("button", { name: "Form Cross-Model Group Project" }).click();
  await expect(wall).toContainText("Cross-family review recorded");
  await expect(wall).toContainText("Hop 2/3");
  await expect(wall).toContainText("Independent reviewer · opus");
  await expect(wall).toContainText("Builder · sol");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(wall).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible();
});

test("desktop observes a live-mode fixture without controls or writes", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  bus.environments = [{ environmentId: "private", status: "live", label: "Air" }];
  bus.reconcileThreads(mapThreadSnapshot({ threadId: "private-thread", status: "running", model: "gemini-2.5-pro" }, "private"));
  const server = startServer({ port: 38973, bus, readToken: "e2e-read", origins: ["http://127.0.0.1:4193"], webhook: {} });
  await once(server, "listening");
  const writes: string[] = [];
  page.on("request", req => { if (req.method() !== "GET") writes.push(req.method()); });
  try {
    await page.goto("/#office");
    const wall = page.getByRole("complementary", { name });
    await expect(wall).toContainText("Air");
    await expect(wall).toContainText("neon");
    await expect(wall.getByRole("button")).toHaveCount(0);
    await expect(wall).not.toContainText("private");
    expect(writes).toEqual([]);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
});
