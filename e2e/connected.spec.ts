import { expect, test, type Page } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:4195", viewport: { width: 390, height: 664 } });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("a writer can finish off the shelf without taking focus or replacing an unsent idea", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let requests = 0;
  await page.route("**/r2-flow/prompt", async (route) => {
    requests++;
    await gate;
    await route.continue();
  });
  await page.goto("/#flow");
  await button(page, "Try an idea").tap();
  await button(page, "Shape with Sonnet").tap();
  await button(page, "Minimize Flow").tap();
  const ticket = button(page, "Writing your Flow prompt");
  await expect(ticket).toBeVisible();
  for (const [width, height] of [[320, 568], [568, 320], [768, 1024], [390, 664]] as const) {
    await page.setViewportSize({ width, height });
    await expect(ticket).toBeInViewport({ ratio: .98 });
    expect(await ticket.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const next = document.querySelector(".tabs")!.getBoundingClientRect();
      const status = document.querySelector(".connection")!.getBoundingClientRect();
      return box.width >= 44 && box.height >= 44 && box.right <= status.left &&
        (box.bottom <= next.top || box.right <= next.left);
    })).toBe(true);
  }
  await button(page, "My stack").tap();
  await page.getByRole("group", { name: "Tool slots" }).getByRole("button", { name: "Google Flow" }).tap();
  await button(page, "Remove").tap();
  await button(page, "Close my stack").tap();
  await page.getByRole("tab", { name: /Talk/ }).tap();
  const input = page.getByRole("textbox", { name: "Message R2-T3" });
  const second = "Flow, a candle lights a tiny bookstore";
  await input.fill(second);
  await button(page, "Return to current Flow draft").tap();
  await expect(page.getByRole("dialog")).toContainText("little orange cat");
  await button(page, "Minimize Flow").tap();
  await page.getByRole("tab", { name: /Talk/ }).tap();
  await input.focus();
  release();
  const ready = button(page, "Flow prompt ready");
  await expect(ready).toBeVisible();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(second);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await ready.tap();
  await expect(page.getByRole("textbox", { name: "Your Flow prompt" })).toHaveValue(/paper cat/);
  await button(page, "Close Flow").tap();
  await expect(ready).toHaveCount(0);
  expect(requests).toBe(1);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/paper cat|orange cat|bookstore/);
});

test("Back minimizes a still-running writer and its timeout stays recoverable", async ({ page }) => {
  await page.clock.install();
  await page.goto("/#office");
  await button(page, "Google Flow").waitFor();
  await page.evaluate(() => { location.hash = "flow"; });
  const input = page.getByRole("textbox", { name: "What’s the scene?" });
  await input.fill("Wait for a comet");
  await button(page, "Shape with Sonnet").tap();
  await expect(button(page, "Minimize Flow")).toBeVisible();
  await page.goBack();
  await expect(button(page, "Writing your Flow prompt")).toBeVisible();
  await page.getByRole("tab", { name: "Threads" }).tap();
  await page.clock.fastForward(46_000);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(page, "Check your Flow draft").tap();
  await expect(page.getByRole("alert")).toContainText("took too long");
  await expect(input).toHaveValue("Wait for a comet");
  await expect(input).toBeEditable();
});

test("a stalled writer releases the phone and leaves the idea editable", async ({ page }) => {
  await page.clock.install();
  await page.goto("/#flow");
  const input = page.getByRole("textbox", { name: "What’s the scene?" });
  await input.fill("Wait for a comet");
  await button(page, "Shape with Sonnet").tap();
  await expect(button(page, "Stop waiting")).toBeVisible();
  await page.clock.fastForward(46_000);
  await expect(page.getByRole("alert")).toContainText("took too long");
  await expect(input).toHaveValue("Wait for a comet");
  await expect(input).toBeEditable();
  await expect(button(page, "Shape with Sonnet")).toBeEnabled();
});

test("an interrupted or declined Claude draft keeps the idea and the free guide stays selected", async ({ page }) => {
  const writers: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/r2-flow/prompt")) writers.push(request.headers()["x-r2-writer"] ?? "");
  });
  await page.goto("/#flow");
  const input = page.getByRole("textbox", { name: "What’s the scene?" });
  const write = button(page, "Shape with Sonnet");
  await input.fill("Wait for a comet");
  await write.tap();
  await button(page, "Stop waiting").tap();
  await expect(input).toHaveValue("Wait for a comet");
  await input.fill("Refuse this scene");
  await write.tap();
  await expect(page.getByRole("alert")).toContainText("Try a different scene");
  await expect(input).toHaveValue("Refuse this scene");
  await button(page, "Use the free guide").tap();
  await input.fill("An orange cat on a sailboat");
  await button(page, "Shape my prompt").tap();
  await page.getByRole("button", { name: /Edit idea/ }).tap();
  await expect(button(page, "Shape my prompt")).toBeVisible();
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(button(page, "Paper cutout")).toBeInViewport({ ratio: .98 });
  await expect(button(page, "Use Claude Sonnet")).toBeInViewport({ ratio: .98 });
  await expect(button(page, "Return to my prompt")).toBeInViewport({ ratio: .98 });
  await page.setViewportSize({ width: 390, height: 664 });
  await button(page, "Close Flow").tap();
  await button(page, "Google Flow").tap();
  await expect(button(page, "Shape my prompt")).toBeVisible();
  expect(writers).toEqual(["sonnet", "sonnet"]);
});

test("a render requires the reviewed text and an explicit payment gesture, even after edits", async ({ page }) => {
  const renders: unknown[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/r2-flow/render")) renders.push(req.postDataJSON());
  });
  await page.goto("/#flow");
  await button(page, "Try an idea").tap();
  await button(page, "Shape with Sonnet").tap();
  const draft = page.getByRole("textbox", { name: "Your Flow prompt" });
  await expect(draft).toHaveValue(/paper cat/);
  const render = page.getByRole("button", { name: /Render here with Gemini/ });
  await render.tap();
  const pay = button(page, "Pay & render");
  await expect(button(page, "Cancel")).toBeFocused();
  await expect(pay).toBeInViewport({ ratio: .98 });
  const prompt = "A paper cat rows toward a red lighthouse.";
  await draft.fill(prompt);
  await expect(pay).toHaveCount(0);
  expect(renders).toEqual([]);
  await render.tap();
  await pay.tap();
  await expect(page.getByText("Gemini is filming your scene…")).toBeVisible();
  await expect(button(page, "Minimize Flow")).toHaveCount(0);
  await expect.poll(() => renders).toEqual([{ prompt, aspect: "9:16", approve: "paid-google-video" }]);
  await button(page, "Close Flow").tap();
  await button(page, "Google Flow").tap();
  await expect(page.getByRole("alert")).toContainText(/billing/);
  await expect(draft).toHaveValue(prompt);
  expect(renders).toHaveLength(1);
});
