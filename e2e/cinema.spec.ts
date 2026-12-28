import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { goToView } from "./views.ts";

const baseURL = "http://127.0.0.1:4194";
test.use({ baseURL, viewport: { width: 390, height: 744 } });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const cinema = (page: Page) => page.getByRole("dialog", { name: "Office cinema" });
const picture = (page: Page) => cinema(page).locator(".drop-screen");

test("one rough idea sends the projectionist to the moved projector, then screens a real, saveable MP4", async ({ page, context }) => {
  test.slow();
  const requests: string[] = [];
  page.on("request", req => {
    if (req.url().startsWith("blob:")) return;
    if (new URL(req.url()).origin !== baseURL || req.method() !== "GET") requests.push(req.url());
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("r2-t3:my-stack", JSON.stringify(["flow", "figma", "github"]));
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async () => { document.body.dataset.copied = "yes"; },
    } });
  });
  await page.goto("/#flow");
  await button(page, "Try an idea").tap();
  await expect(button(page, "Make film")).toBeInViewport({ ratio: .98 });
  await button(page, "Make film").tap();
  await expect(page).toHaveURL(/#office$/);
  const actor = page.locator("[data-projectionist]");
  await expect(actor).toHaveAttribute("data-walking", "true");
  await expect(actor.locator(".carry-reel")).toBeVisible();
  await expect(page.locator(".tool-shelf button").first()).toHaveAttribute("data-lit", "true");
  await expect(actor).toHaveAttribute("data-zone", "nook");
  await expect(actor).toHaveAttribute("data-arrived", "true", { timeout: 10_000 });
  await expect(cinema(page)).toHaveAttribute("data-arrived", "true");
  const video = cinema(page).locator("video");
  await expect(video).toBeVisible({ timeout: 55_000 });
  await expect(video).toHaveAttribute("playsinline", "");
  await expect(picture(page)).toHaveAttribute("data-playback", "playing", { timeout: 12_000 });
  await button(page, "Pause film").tap();
  await expect(picture(page)).toHaveAttribute("data-playback", "paused");
  const info = await video.evaluate((n: HTMLVideoElement) => [n.videoWidth, n.videoHeight, n.duration]);
  expect(info).toEqual([720, 1280, 6]);
  const src = await video.getAttribute("src");
  expect(src).toMatch(/^blob:/);
  const save = page.getByRole("link", { name: "Save video" });
  const downloadUrl = await save.getAttribute("href");
  expect(downloadUrl).toMatch(/^blob:/);
  for (const [width, height] of [[568,320], [320,568], [390,744]] as const) {
    await page.setViewportSize({ width, height });
    await expect(picture(page)).toBeInViewport({ ratio: .99 });
    await expect(button(page, "Play")).toBeInViewport({ ratio: .99 });
    await expect(video).toHaveAttribute("src", src!);
  }
  const surface = button(page, "Play film");
  const moment = () => video.evaluate((v: HTMLVideoElement) => v.currentTime);
  const settled = () => video.evaluate((v: HTMLVideoElement) => v.seeking ? -1 : v.currentTime);
  const paused = await moment();
  await surface.press("ArrowRight");
  await expect.poll(settled).toBeGreaterThan(paused + .02);
  const box = (await surface.boundingBox())!;
  await page.mouse.move(box.x + 14, box.y + 24);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 14, box.y + 24, { steps: 10 });
  await page.mouse.up();
  await expect.poll(settled).toBeGreaterThan(paused + 2.8);
  await expect(picture(page)).toHaveAttribute("data-playback", "paused");
  const download = page.waitForEvent("download");
  await save.tap();
  const file = await download;
  expect(file.suggestedFilename()).toBe("R2-T3.mp4");
  const bytes = await readFile(await file.path());
  expect(bytes.byteLength).toBeGreaterThan(20_000);
  expect(bytes.toString("ascii", 4, 8)).toBe("ftyp");
  await button(page, "Play").tap();
  await expect(picture(page)).toHaveAttribute("data-playback", "ended", { timeout: 12_000 });
  await button(page, "Replay film").tap();
  await expect(picture(page)).toHaveAttribute("data-playback", "playing");
  await expect.poll(moment).toBeLessThan(2);
  await expect(picture(page)).toHaveAttribute("data-playback", "ended", { timeout: 12_000 });
  await expect(save).toHaveAttribute("href", downloadUrl!);
  await button(page, "Edit idea").tap();
  await expect(page.getByRole("textbox", { name: "What’s the scene?" })).toHaveValue(/orange cat/);
  await button(page, "Last film").tap();
  await expect(video).toBeVisible();
  await button(page, "Back to office").tap();
  await expect(cinema(page)).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveAttribute("data-copied");
  expect(context.pages()).toHaveLength(1);
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]))).not.toMatch(/orange cat|blob:/);
});

test("keyboard inspection releases the projectionist before the screening", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.addInitScript(() => Object.defineProperty(window, "VideoEncoder", { value: undefined }));
  await page.goto("/#office");
  await button(page, "Muse").press("Enter");
  await expect(page.getByRole("dialog", { name: "Muse" })).toBeVisible();
  await button(page, "Google Flow").press("Enter");
  await button(page, "Try an idea").press("Enter");
  await button(page, "Make film").press("Enter");
  await expect(page.locator("[data-projectionist]")).toHaveAttribute("data-bot", "muse");
  await expect(cinema(page)).toHaveAttribute("data-lit", "true", { timeout: 12_000 });
  await button(page, "Back to office").press("Enter");
  await expect(button(page, "Google Flow")).toBeFocused();
  await expect(page.getByRole("dialog", { name: "Muse" })).toHaveCount(0);
});

test("Talk can screen an on-device film, even without a video encoder or pinned projector", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", request => { if (request.method() === "POST") posts.push(request.url()); });
  await page.addInitScript(() => {
    Object.defineProperty(window, "VideoEncoder", { value: undefined });
    localStorage.setItem("r2-t3:my-stack", "[null,null,null]");
  });
  await page.goto("/#talk");
  const original = "Flow, a tiny yellow robot skateboards in the rain";
  const field = page.getByRole("textbox", { name: "Message R2-T3" });
  await field.fill(original);
  await button(page, "Make film").tap();
  await expect(cinema(page)).toBeVisible();
  await expect(picture(page)).toHaveAttribute("data-live", "true");
  await expect(cinema(page).locator("canvas")).toBeVisible();
  await expect(picture(page)).toHaveAttribute("data-playback", "paused");
  await expect(cinema(page).getByRole("link")).toHaveCount(0);
  await button(page, "Play film").tap();
  await expect(picture(page)).toHaveAttribute("data-playback", "playing");
  await button(page, "Pause").tap();
  await button(page, "Back to office").tap();
  await expect(page.locator(".tool-shelf")).toHaveCount(0);
  await goToView(page, "Talk to R2-T3");
  await expect(field).toHaveValue(original);
  expect(posts).toEqual([]);
});

test("a stopped print can’t overwrite the next take, and unmatched ideas offer a title before making it", async ({ page }) => {
  await page.addInitScript(() => {
    const Original = window.Worker;
    let first = true;
    window.Worker = class extends Original {
      override postMessage(message: unknown) {
        if (!first) return super.postMessage(message);
        first = false;
        // Hold the first local worker until the user explicitly stops.
      }
      override terminate() {
        document.body.dataset.stopped = "yes";
        super.terminate();
      }
    };
  });
  await page.goto("/#flow");
  const field = page.getByRole("textbox", { name: "What’s the scene?" });
  await field.fill("Fog dissolves above Tokyo");
  await expect(button(page, "Animate title")).toBeVisible();
  await button(page, "Animate title").tap();
  await expect(cinema(page).getByRole("progressbar")).toBeVisible();
  await button(page, "Minimize screening").tap();
  await button(page, "Watch the projector").tap();
  await button(page, "Stop waiting").tap();
  await expect(page.locator("body")).toHaveAttribute("data-stopped", "yes");
  await button(page, "Return to draft").tap();
  await button(page, "Edit idea").tap();
  await expect(field).toHaveValue("Fog dissolves above Tokyo");
  await field.fill("a blue rocket leaves earth");
  await expect(button(page, "Make film")).toBeEnabled();
  await button(page, "Make film").tap();
  await expect(cinema(page).locator("video")).toBeVisible({ timeout: 26_000 });
  await expect(cinema(page).getByRole("alert")).toHaveCount(0);
});

test("a blocked autoplay offers a tap on the same film without repeating the job", async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      HTMLMediaElement.prototype.play = play;
      return Promise.reject(new DOMException("A gesture is required", "NotAllowedError"));
    };
  });
  let workers = 0;
  page.on("worker", () => workers++);
  await page.goto("/#flow");
  await button(page, "Try an idea").tap();
  await button(page, "Make film").tap();
  await expect(picture(page)).toHaveAttribute("data-playback", "paused", { timeout: 55_000 });
  const surface = button(page, "Play film");
  await expect(surface.locator("svg")).toBeVisible();
  await surface.tap();
  await expect(picture(page)).toHaveAttribute("data-playback", "playing");
  await expect.poll(() => cinema(page).locator("video").evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(.1);
  expect(workers).toBe(1);
});
