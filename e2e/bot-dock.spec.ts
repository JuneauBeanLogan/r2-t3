import { expect, test } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:4194" });

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`external dock rehearses routes locally at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const unexpected: string[] = [];
    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== "http://127.0.0.1:4194" || request.method() !== "GET" || url.pathname.startsWith("/api/")) {
        unexpected.push(request.method());
        await route.abort();
      } else await route.continue();
    });
    await page.goto("/#talk");
    const draft = page.getByRole("textbox", { name: "Message R2-T3" });
    const launch = page.getByRole("button", { name: /External bot dock/ });
    await expect(launch).toBeInViewport({ ratio: 1 });
    await launch.tap();
    const dock = page.getByRole("dialog", { name: "External bot dock" });
    await expect(dock).toBeVisible();
    const slots = dock.getByRole("listitem");
    await expect(slots).toHaveCount(4);
    await expect(dock.getByText("FAIL-CLOSED · NOT CONNECTED", { exact: true })).toHaveCount(4);
    for (const [example, slot, action] of [
      ["Play focus music on Spotify", "Spotify Bot", "external_send"],
      ["Order Taco Bell", "Food/Merchant Bots", "purchase"],
    ] as const) {
      await dock.getByRole("button", { name: example, exact: true }).tap();
      const status = dock.getByRole("status");
      await expect(status).toContainText("Blocked · " + slot);
      await expect(status).toContainText("Approval Card required");
      await expect(status).toContainText(action);
      await expect(status).not.toContainText("Grok");
    }
    await dock.getByRole("textbox", { name: "Test a route" }).fill("git push");
    await expect(dock.getByRole("status")).toContainText("git_push");
    expect(await dock.evaluate(el => el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll("button,input")].every(item => {
        const rect = item.getBoundingClientRect();
        return rect.width >= 44 && rect.height >= 44;
      }))).toBe(true);
    await slots.last().scrollIntoViewIfNeeded();
    await expect(slots.last()).toBeInViewport();
    await dock.getByRole("button", { name: "Close external bot dock" }).tap();
    await expect(draft).toHaveValue("");
    await expect(page.getByRole("log")).not.toContainText(/Taco Bell|Spotify|git push/);
    expect(unexpected).toEqual([]);
  });
}
