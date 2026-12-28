import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { goToView } from "./views.ts";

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
      const next = document.querySelector(".view-control")!.getBoundingClientRect();
      const status = document.querySelector(".connection")!.getBoundingClientRect();
      return box.width >= 44 && box.height >= 44 && box.right <= status.left &&
        (box.bottom <= next.top || box.right <= next.left);
    })).toBe(true);
  }
  await button(page, "My stack").tap();
  await page.getByRole("group", { name: "Tool slots" }).getByRole("button", { name: "Google Flow" }).tap();
  await button(page, "Remove").tap();
  await button(page, "Close my stack").tap();
  await goToView(page, "Talk to R2-T3");
  const input = page.getByRole("textbox", { name: "Message R2-T3" });
  const second = "Flow, a candle lights a tiny bookstore";
  await input.fill(second);
  await button(page, "Return to current Flow draft").tap();
  await expect(page.getByRole("dialog")).toContainText("little orange cat");
  await button(page, "Minimize Flow").tap();
  await goToView(page, "Talk to R2-T3");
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
  await goToView(page, "Threads");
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
  const cinema = page.getByRole("dialog", { name: "Office cinema" });
  await expect(cinema.getByText("Gemini is filming your scene…")).toBeVisible();
  await expect(cinema).toContainText(prompt);
  await expect.poll(() => renders).toEqual([{ prompt, aspect: "9:16", approve: "paid-google-video" }]);
  await button(page, "Stop waiting").tap();
  await expect(cinema.getByRole("alert")).toContainText("charge");
  await button(page, "Return to draft").tap();
  await expect(draft).toHaveValue(prompt);
  await button(page, "Close Flow").tap();
  await button(page, "Google Flow").tap();
  await expect(page.getByRole("alert")).toContainText(/billing/);
  await expect(draft).toHaveValue(prompt);
  expect(renders).toHaveLength(1);
});

test("one approved idea reaches the office as a playable, downloadable film without copying or paying twice", async ({ page }) => {
  const idea = "like a paper cat at sea, moon coming up";
  const prompt = "A paper cat sails across a fjord. The moon rises.";
  const calls: unknown[] = [];
  page.on("request", req => {
    if (req.url().endsWith("/r2-flow/prompt")) calls.push([req.headers()["x-r2-writer"], req.postDataJSON()]);
    if (req.url().endsWith("/r2-flow/render")) calls.push(["render", req.postDataJSON()]);
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async () => { document.body.dataset.copied = "yes"; },
    } });
    window.open = () => { document.body.dataset.popup = "yes"; return null; };
  });
  // Hold only the transport. The approved body still goes to the real lab
  // middleware and both provider calls terminate in fixture-providers.mjs.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/r2-flow/render", async route => {
    await gate;
    await route.continue();
  });
  await page.goto("/#flow");
  await page.getByRole("textbox", { name: "What’s the scene?" }).fill(idea);
  await page.getByRole("button", { name: /Render here with Gemini/ }).tap();
  const confirm = page.getByRole("group", { name: "Confirm video generation" });
  await expect(confirm).toContainText("Claude Sonnet");
  await expect(confirm).toContainText("Gemini API");
  expect(calls).toEqual([]);
  await button(page, "Pay & render").tap();
  const cinema = page.getByRole("dialog", { name: "Office cinema" });
  await expect(cinema).toContainText(prompt);
  await expect(page).toHaveURL(/#office$/);
  await button(page, "Minimize screening").tap();
  await button(page, "Watch the projector").tap();
  await expect(cinema).toContainText(prompt);
  await button(page, "Minimize screening").tap();
  await goToView(page, "Threads");
  release();
  await expect(button(page, "Your film is ready")).toBeVisible();
  await expect(cinema).toHaveCount(0);
  await button(page, "Your film is ready").tap();

  const video = cinema.locator("video");
  await expect(video).toBeInViewport({ ratio: .98 });
  await expect(video).toHaveJSProperty("playsInline", true);
  await expect(video).toHaveJSProperty("muted", true);
  await button(page, "Play film").tap();
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0);
  await expect(button(page, "Replay film")).toBeVisible({ timeout: 12_000 });
  await button(page, "Replay film").tap();
  await expect(button(page, "Pause film")).toBeVisible();
  const saving = page.waitForEvent("download");
  await cinema.getByRole("link", { name: "Save video" }).tap();
  const download = await saving;
  expect(download.suggestedFilename()).toMatch(/\.mp4$/);
  expect(await readFile(await download.path())).toEqual(await readFile(new URL("./fixtures/projector.mp4", import.meta.url)));
  await button(page, "Back to office").tap();
  await button(page, "Google Flow").tap();
  await button(page, "Replay in office").tap();
  await expect(video).toBeVisible();
  await button(page, "Edit idea").tap();
  await button(page, "Use the free guide").tap();
  await page.getByRole("textbox", { name: "What’s the scene?" }).fill("A fox on a hill");
  await button(page, "Shape my prompt").tap();
  const previous = page.getByRole("link", { name: /Save last Gemini film/ });
  await expect(previous).toBeVisible();
  const secondSave = page.waitForEvent("download");
  await previous.tap();
  expect(await readFile(await (await secondSave).path())).toEqual(await readFile(await download.path()));
  await button(page, "Close Flow").tap();
  await goToView(page, "Talk to R2-T3");
  await page.getByRole("textbox", { name: "Message R2-T3" }).fill("Flow, a robot on wheels");
  await expect(button(page, "Open Gemini projector…")).toBeVisible();
  await expect(button(page, "Make film")).toHaveCount(0);
  expect(calls).toEqual([
    ["sonnet", { idea, aspect: "9:16", style: "auto" }],
    ["render", { prompt, aspect: "9:16", approve: "paid-google-video" }],
  ]);
  await expect(page.locator("body")).not.toHaveAttribute("data-copied");
  await expect(page.locator("body")).not.toHaveAttribute("data-popup");
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]))).not.toMatch(/paper cat|fjord/);
});

test("a lost video response leaves the approved draft and billing warning recoverable", async ({ page }) => {
  await page.clock.install();
  let calls = 0;
  // Simulate a lost connection on the phone before the request reaches the lab.
  await page.route("**/r2-flow/render", () => { calls++; });
  await page.goto("/#flow");
  await button(page, "Try an idea").tap();
  await button(page, "Use the free guide").tap();
  await page.getByRole("button", { name: /Render here with Gemini/ }).tap();
  await button(page, "Pay & render").tap();
  await expect.poll(() => calls).toBe(1);
  await button(page, "Minimize screening").tap();
  await page.clock.fastForward(196_000);
  await button(page, "Check your Flow draft").tap();
  await expect(page.getByRole("alert")).toContainText("billing");
  await button(page, "Return to draft").tap();
  await expect(page.getByRole("textbox", { name: "Your Flow prompt" })).toHaveValue(/little orange cat/);
  expect(calls).toBe(1);
});

test("Talk stays on device with paid services enabled and the same script can be offered to Gemini", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", req => { if (req.method() === "POST") posts.push(req.url()); });
  await page.addInitScript(() => {
    Object.defineProperty(window, "VideoEncoder", { value: undefined });
  });
  await page.goto("/#talk");
  const message = page.getByRole("textbox", { name: "Message R2-T3" });
  const make = button(page, "Make film");
  await message.fill("Flow, a tiny rocket lifts off at dawn");
  await make.tap();
  await expect(page.getByRole("dialog", { name: "Office cinema" }).locator("canvas")).toBeVisible();
  await button(page, "Back to office").tap();
  await button(page, "Google Flow").tap();
  const draft = page.getByRole("textbox", { name: "Your Flow prompt" });
  await expect(draft).toHaveValue(/tiny rocket lifts off/);
  const script = await draft.inputValue();
  await expect(button(page, "Replay on device")).toBeVisible();
  await page.getByRole("button", { name: /Render here with Gemini/ }).tap();
  const confirm = page.getByRole("group", { name: "Confirm video generation" });
  await expect(confirm).toContainText("Gemini API");
  await expect(confirm).not.toContainText(/Sonnet|Anthropic/);
  await button(page, "Cancel").tap();
  await expect(draft).toHaveValue(script);

  const edit = "A red rocket lifts off at dawn.";
  await draft.fill(edit);
  await button(page, "Close Flow").tap();
  await goToView(page, "Talk to R2-T3");
  await message.fill("Flow, a boat in the mist");
  await expect(make).toHaveCount(0);
  await button(page, "Open Gemini projector…").tap();
  await expect(page.getByRole("textbox", { name: "What’s the scene?" })).toHaveValue("a boat in the mist");
  await button(page, "Return to my prompt").tap();
  await expect(draft).toHaveValue(edit);
  expect(posts).toEqual([]);
});
