import { expect, test, type Page } from "@playwright/test";
import { goToView } from "./views.ts";

const baseURL = "http://127.0.0.1:4194";
test.use({ baseURL, viewport: { width: 390, height: 664 } });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const idea = (page: Page) => page.getByRole("textbox", { name: "What’s the scene?" });
const prompt = (page: Page) => page.getByRole("textbox", { name: "Your Flow prompt" });

test("a rough idea becomes an editable private prompt and follows you back to the projector", async ({ page }) => {
  const outbound: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).origin !== baseURL || req.method() !== "GET") outbound.push(req.url());
  });
  await page.goto("/#flow");
  await expect(page.getByRole("dialog", { name: "Office projector" })).toBeVisible();
  await expect(button(page, "Shape my prompt")).toBeDisabled();
  await expect(page.locator(".flow")).toContainText("Built-in guide");
  await button(page, "Try an idea").tap();
  const original = await idea(page).inputValue();
  await button(page, "Paper cutout").tap();
  await button(page, "Wide 16:9").tap();
  await button(page, "Shape my prompt").tap();
  await expect(page.getByRole("heading", { name: "Office projector" })).toHaveAccessibleDescription("Your prompt is ready.");
  await expect(prompt(page)).toHaveValue(/little orange cat.*16:9.*hand-cut paper.*reflection/);
  const revised = "A private draft with a blue paper boat.";
  await prompt(page).fill(revised);
  await expect(page.getByRole("button", { name: /Gemini|Sonnet|Haiku/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Edit idea/ }).tap();
  await expect(idea(page)).toHaveValue(original);
  await expect(button(page, "Paper cutout")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Return to my prompt").tap();
  await button(page, "Close Flow").tap();
  await expect(page).toHaveURL(/#office$/);
  await button(page, "Google Flow").tap();
  await expect(prompt(page)).toHaveValue(revised);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "Google Flow")).toBeFocused();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]))).not.toMatch(/private draft|orange cat/);
  await page.reload();
  await button(page, "Google Flow").tap();
  await expect(idea(page)).toHaveValue("");
  expect(outbound).toEqual([]);
});

test("Talk offers the projector without sending either the message or a request", async ({ page }) => {
  const posted: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST") posted.push(request.url()); });
  await page.goto("/#talk");
  const message = page.getByRole("textbox", { name: "Message R2-T3" });
  const open = button(page, "Shape a video prompt in Flow");
  await message.fill("Check the data flow");
  await expect(open).toHaveCount(0);
  const original = "Flow, a candle lights a tiny bookstore";
  await message.fill(original);
  await open.tap();
  await expect(idea(page)).toHaveValue("a candle lights a tiny bookstore");
  await button(page, "Close Flow").tap();
  await goToView(page, "Talk to R2-T3");
  await expect(message).toHaveValue(original);
  expect(posted).toEqual([]);
});

test("only a tap copies the final edit and opens the fixed Flow URL without a prompt or opener", async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async (text: string) => { document.body.dataset.copied = text; },
    } });
  });
  const visits: string[] = [];
  await context.route("https://flow.google.com/**", (route) => {
    visits.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: "<title>Mock Flow</title>" });
  });
  await page.goto("/#office");
  await button(page, "Google Flow").tap();
  await idea(page).fill("Um, can you make a video of a silver robot in a workshop?");
  await button(page, "Shape my prompt").tap();
  await expect(page.locator("body")).not.toHaveAttribute("data-copied");
  await expect(button(page, "Copy only")).toHaveCount(0);
  await button(page, "Export prompt").tap();
  await button(page, "Copy only").tap();
  await expect(page.locator("body")).toHaveAttribute("data-copied", await prompt(page).inputValue());
  await expect(page.getByRole("link", { name: "Open Flow" })).toBeVisible();
  const final = "At night the robot stamps a tiny silver star.";
  await prompt(page).fill(final);
  await expect(page.locator("body")).not.toHaveAttribute("data-copied", final);
  await expect(page.getByRole("link", { name: "Open Flow" })).toHaveCount(0);
  expect(visits).toEqual([]);
  const target = context.waitForEvent("page");
  await button(page, "Copy & open Flow").tap();
  const opened = await target;
  await expect(opened).toHaveTitle("Mock Flow");
  expect(await opened.evaluate(() => window.opener === null)).toBe(true);
  await expect(page.locator("body")).toHaveAttribute("data-copied", final);
  expect(visits).toEqual(["https://flow.google.com/"]);
});

test("clipboard or popup denial leaves a one-tap link and recoverable text", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async () => {
        if (!document.body.dataset.allow) throw new Error("denied");
      },
    } });
    window.open = () => null;
  });
  await page.goto("/#flow");
  await button(page, "Try an idea").tap();
  await button(page, "Shape my prompt").tap();
  await button(page, "Export prompt").tap();
  await button(page, "Copy & open Flow").tap();
  await expect(page.getByText(/Copy the selected text/)).toBeVisible();
  expect(await prompt(page).evaluate((area: HTMLTextAreaElement) => area.selectionEnd - area.selectionStart))
    .toBe((await prompt(page).inputValue()).length);
  const link = page.getByRole("link", { name: "Open Flow" });
  await expect(link).toHaveAttribute("href", "https://flow.google.com/");
  await prompt(page).fill("Portrait of our goldfish.");
  await page.evaluate(() => { document.body.dataset.allow = "yes"; });
  await button(page, "Copy & open Flow").tap();
  await expect(page.getByText(/Copied. Tap Open Flow/)).toBeVisible();
  await expect(link).toHaveAttribute("rel", /noopener/);
});

test("the director fits a small iPhone and remains reachable through rotation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/#flow");
  const modal = page.getByRole("dialog");
  await expect(button(page, "Try an idea")).toBeInViewport({ ratio: 1 });
  await expect(button(page, "Shape my prompt")).toBeInViewport({ ratio: 1 });
  await button(page, "Try an idea").tap();
  for (const [width, height] of [[320,568],[568,320],[844,390]] as const) {
    await page.setViewportSize({ width, height });
    expect(await modal.evaluate((dialog) => {
      const controls = Array.from(dialog.querySelectorAll("button"));
      return dialog.scrollWidth <= dialog.clientWidth + 1 &&
        controls.every((el) => el.offsetHeight >= 44 && el.offsetWidth >= 44);
    })).toBe(true);
  }
  await button(page, "Shape my prompt").tap();
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(button(page, "Make film")).toBeInViewport({ ratio: .98 });
  await button(page, "Export prompt").tap();
  await expect(button(page, "Copy & open Flow")).toBeInViewport({ ratio: .98 });
  await expect(prompt(page)).toBeEditable();
});
