import { expect, test, type Page } from "@playwright/test";
import { goToView } from "./views.ts";

test.use({ baseURL: "http://127.0.0.1:4194" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const message = (page: Page) => page.getByRole("textbox", { name: "Message R2-T3" });
const idea = (page: Page) => page.getByRole("textbox", { name: "What’s the scene?" });

test("an addressed scene opens a draft on Return without posting or entering the project queue", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST") requests.push(request.url()); });
  await page.goto("/#talk");
  const input = message(page);
  const open = button(page, "Open Flow draft");
  for (const invalid of ["Flow,", "Flow, " + "a".repeat(2401)]) {
    await input.fill(invalid);
    await expect(open).toBeDisabled();
    await input.press("Enter");
    await expect(input).toHaveValue(invalid);
  }

  const scene = "Dot, launch a rocket over the sea";
  await input.fill("Flow, " + scene);
  await expect(button(page, "Send")).toHaveCount(0);
  await input.press("Enter");
  await expect(idea(page)).toHaveValue(scene);
  await button(page, "Close Flow").tap();
  await expect(button(page, "Run")).toBeVisible();
  await goToView(page, "Talk to R2-T3");
  await expect(input).toHaveValue("Flow, " + scene);
  await expect(page.getByRole("log")).not.toContainText(scene);
  expect(requests).toEqual([]);
});

test("a new scene protects unfinished edits and keeps a reviewed prompt restorable", async ({ page }) => {
  await page.goto("/#flow");
  await idea(page).fill("A blue kite");
  await button(page, "Close Flow").tap();
  await goToView(page, "Talk to R2-T3");
  await message(page).fill("Flow, a paper ferry");
  await expect(button(page, "Return to current Flow draft")).toBeVisible();
  await button(page, "Open Flow draft").tap();
  await expect(idea(page)).toHaveValue("A blue kite");
  await button(page, "Shape my prompt").tap();
  const prompt = page.getByRole("textbox", { name: "Your Flow prompt" });
  await prompt.fill("My edited kite shot");
  await button(page, "Close Flow").tap();
  await goToView(page, "Talk to R2-T3");
  await expect(message(page)).toHaveValue("Flow, a paper ferry");
  await button(page, "Shape a video prompt in Flow").tap();
  await expect(idea(page)).toHaveValue("a paper ferry");
  await button(page, "Return to my prompt").tap();
  await expect(prompt).toHaveValue("My edited kite shot");
});

test("dictation waits for review and a teammate can still get a film assignment", async ({ page }) => {
  await page.addInitScript(() => {
    class Recognition {
      onresult?: (event: { results: { transcript: string }[][] }) => void;
      onend?: () => void;
      start() { this.onresult?.({ results: [[{ transcript: "Flow, a lunar eclipse" }]] }); }
      stop() { this.onend?.(); }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
  });
  await page.goto("/#talk");
  const mic = button(page, "Speak to R2-T3");
  await mic.tap();
  await expect(message(page)).toHaveValue("Flow, a lunar eclipse");
  await expect(button(page, "Open Flow draft")).toBeDisabled();
  await mic.tap();
  await expect(button(page, "Open Flow draft")).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("log")).not.toContainText("lunar eclipse");
  await message(page).fill("Muse, make a short film about Mars");
  await expect(button(page, "Send")).toBeEnabled();
  await expect(button(page, "Shape a video prompt in Flow")).toBeVisible();
});
