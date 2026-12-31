import { expect, test, type Locator } from "@playwright/test";
import { goToView } from "./views.ts";

test.use({ baseURL: "http://127.0.0.1:4194" });

const height = async (control: Locator) => (await control.boundingBox())!.height;

test("the datapad opens from the glance strip and hands focus back", async ({ page }) => {
  await page.goto("/#office");
  const strip = page.getByRole("button", { name: /^Open datapad/ });
  const sheet = page.getByRole("dialog", { name: "Datapad" });
  const close = sheet.getByRole("button", { name: "Close", exact: true });
  await expect(strip).toBeVisible();
  expect(await height(strip)).toBeGreaterThanOrEqual(44);

  await strip.tap();
  await expect(sheet).toBeVisible();
  const controls = await sheet.locator("button:visible, a[href]:visible").all();
  expect(controls.length).toBeGreaterThanOrEqual(3);
  for (const control of controls) expect(await height(control)).toBeGreaterThanOrEqual(44);

  // The board line jumps to the wall without changing which view the address names.
  await sheet.getByRole("link", { name: /Board Wall/ }).press("Enter");
  await expect(sheet.getByRole("heading", { name: "Shared Studio Board Wall" })).toBeInViewport();
  expect(new URL(page.url()).hash).toBe("#office");

  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(strip).toBeFocused();

  await strip.tap();
  await close.tap();
  await expect(sheet).toHaveCount(0);
  await expect(strip).toBeFocused();
});

test("Talk has no datapad or glance strip", async ({ page }) => {
  const hud = page.locator(".hud-pad, .hud-glance").filter({ visible: true });
  for (const [width, height] of [[390, 844], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/#talk");
    await expect(page.getByRole("textbox", { name: "Message R2-T3" })).toBeVisible();
    await expect(hud).toHaveCount(0);
  }
  // Coming from The Office leaves nothing of it behind.
  await page.setViewportSize({ width: 390, height: 844 });
  await goToView(page, "The Office");
  await expect(hud).toHaveCount(1);
  await goToView(page, "Talk to R2-T3");
  await expect(hud).toHaveCount(0);
});

test("an old host reading is not shown again after time away", async ({ page }) => {
  let reads = 0;
  await page.clock.install();
  await page.route("**/api/hud/host", async (route) => {
    // Only the first read answers. The one on return is still in flight when the sheet opens.
    if (reads++) return;
    await route.fulfill({ json: {
      label: "Zamboni", cpus: 12, load: [0.7, 0.5, 0.4], memory: { total: 64e9, free: 60e9 },
      uptimeSeconds: 90_000, sampledAt: "2020-01-01T00:00:00Z",
    } });
  });
  await page.goto("/#office");
  const strip = page.getByRole("button", { name: /^Open datapad/ });
  const host = page.getByRole("dialog", { name: "Datapad" }).locator(".hud-host");
  await strip.tap();
  // The age counts from when the browser got it, not from the server's clock.
  await expect(host).toContainText(/Sampled \ds ago/);
  await page.keyboard.press("Escape");
  await goToView(page, "Talk to R2-T3");
  await page.clock.fastForward(30_000);
  await goToView(page, "The Office");
  await strip.tap();
  await expect(host).toContainText("NOT REPORTED");
  await expect(host).not.toContainText("0.70");
});
