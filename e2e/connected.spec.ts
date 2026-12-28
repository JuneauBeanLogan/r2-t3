import { expect, test, type Page } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:4195", viewport: { width: 390, height: 664 } });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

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
  await expect.poll(() => renders).toEqual([{ prompt, aspect: "9:16", approve: "paid-google-video" }]);
  await button(page, "Close Flow").tap();
  await button(page, "Google Flow").tap();
  await expect(page.getByRole("alert")).toContainText(/billing/);
  await expect(draft).toHaveValue(prompt);
  expect(renders).toHaveLength(1);
});
