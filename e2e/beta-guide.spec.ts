import { once } from "node:events";
import { expect, test, type Page } from "@playwright/test";
import { StudioBus } from "../packages/studio-bus/src/bus.ts";
import { startServer } from "../packages/studio-bus/src/server.ts";

const local = "http://127.0.0.1:4194/#office";
const trigger = (page: Page) => page.getByRole("button", { name: "Beta Guide", exact: true });
const guide = (page: Page) => page.getByRole("dialog", { name: "Beta Guide" });
const help = (page: Page) => page.keyboard.press("Shift+Slash");

test.describe("desktop shortcuts", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("guide toggles, Escape closes, and numbered keys follow available views", async ({ page }) => {
    await page.goto(local);
    await expect(trigger(page)).toBeVisible();
    await expect(page.locator("dialog.beta-guide")).toHaveCount(0);
    await help(page);
    await expect(guide(page)).toContainText("Simulator Demo");
    await page.keyboard.press("2");
    await expect(page).toHaveURL(/#office$/);
    await help(page);
    await expect(page.locator("dialog.beta-guide")).toHaveCount(0);
    await help(page);
    await expect(guide(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.beta-guide")).toHaveCount(0);
    for (const [key, tab] of [["2", "threads"], ["3", "activity"], ["4", "talk"], ["1", "office"]] as const) {
      await page.keyboard.press(key);
      await expect(page.locator("#panel-" + tab)).toBeVisible();
      await expect(page).toHaveURL(new RegExp("#" + tab + "$"));
    }
  });

  test("typing and simulator dialogs keep their own keys", async ({ page }) => {
    await page.goto(local);
    await expect(trigger(page)).toBeVisible();
    await page.keyboard.press("4");
    const field = page.getByRole("textbox", { name: "Message R2-T3" });
    await field.pressSequentially("1234?");
    await expect(field).toHaveValue("1234?");
    await field.fill("");
    await page.getByRole("button", { name: /^Research Pulse/ }).click();
    const pulse = page.getByRole("dialog", { name: "Research Pulse" });
    await pulse.getByRole("button", { name: "Close pulse" }).focus();
    await page.keyboard.press("1");
    await help(page);
    await expect(pulse).toBeVisible();
    await expect(page.locator("dialog.beta-guide")).toHaveCount(0);
    await expect(page).toHaveURL(/#talk$/);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /External bot dock/ }).click();
    const route = page.getByRole("textbox", { name: "Test a route" });
    await route.fill("");
    await route.pressSequentially("13?");
    await expect(route).toHaveValue("13?");
    await expect(page.locator("dialog.beta-guide")).toHaveCount(0);
    await expect(page).toHaveURL(/#talk$/);
  });
});

test("360px guide controls are reachable with a thumb", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(local);
  await expect(trigger(page)).toBeInViewport({ ratio: 1 });
  const size = await trigger(page).boundingBox();
  expect(size!.width).toBeGreaterThanOrEqual(44);
  expect(size!.height).toBeGreaterThanOrEqual(44);
  await trigger(page).tap();
  const dialog = guide(page);
  await expect(dialog).toContainText("Keyboard shortcuts");
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const close = dialog.getByRole("button", { name: "Close guide" });
  expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await close.tap();
  await expect(dialog).toHaveCount(0);
});

test("live guide shows health, offers no commands and cannot route to Talk", async ({ page }) => {
  const bus = new StudioBus({ mode: "t3-live" });
  bus.environments = [
    { environmentId: "one", label: "Air", status: "live" },
    { environmentId: "two", label: "FSD", status: "stale", lastError: "private-canary" },
  ];
  const writes: string[] = [];
  page.on("request", r => { if (r.method() !== "GET") writes.push(r.method()); });
  const server = startServer({ bus, port: 38973, readToken: "e2e-read", origins: ["http://127.0.0.1:4193"], webhook: {} });
  await once(server, "listening");
  try {
    await page.goto("/");
    await trigger(page).click();
    const dialog = guide(page);
    await expect(dialog).toContainText("Read-Only Fleet Monitor");
    await expect(dialog).toContainText("Live-Control HOLD: ON");
    await expect(dialog).toContainText("1/2");
    await expect(dialog).not.toContainText(/Talk|canary|https?:/);
    await expect(dialog.getByRole("button")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press("4");
    await expect(page.locator("#panel-activity")).toBeVisible();
    await expect(page.locator("#panel-talk")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Nudge|Send|Spawn|Launch|Stop)\b/i })).toHaveCount(0);
    expect(writes).toEqual([]);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
});
