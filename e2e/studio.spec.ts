import { expect, test, type Page } from "@playwright/test";
import { goToView } from "./views.ts";

test.use({ baseURL: "http://127.0.0.1:4194" });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const actor = (page: Page, name: string) => page.getByRole("group", { name: "Bots" }).getByRole("button", { name });

async function send(page: Page, prompt: string) {
  const input = page.getByRole("textbox", { name: "Message R2-T3" });
  await input.fill(prompt);
  await button(page, "Send").tap();
  await expect(input).not.toBeFocused();
}

test("a first run has a moving lead and an accessible inspector even while paused", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto("/");
  await expect(page.locator("#tab-office")).toHaveAttribute("aria-selected", "true");
  await expect(button(page, "Local simulator")).toBeVisible();
  await button(page, "Pet the studio cat").tap();
  await expect(button(page, "The studio cat is purring")).toBeVisible();
  await button(page, "Switch to daylight").tap();
  await button(page, "Run").tap();
  await expect(page.locator(".room")).toHaveAttribute("data-project", "rocket");
  await expect(page.locator(".walker[data-lead]")).toHaveAttribute("data-bot", "dot");
  await expect(page.locator(".miniature .project-sketch")).toBeVisible();
  await button(page, "Pause scene").tap();
  await actor(page, "Dot").tap();
  const close = button(page, "Close");
  await expect(close).toBeInViewport({ ratio: 1 });
  await close.tap();
  await goToView(page, "Talk to R2-T3");
  await goToView(page, "The Office");
  await expect(button(page, "Switch to northern lights")).toBeVisible();
  await button(page, "Resume scene").tap();
  await expect(page.locator(".walker[data-lead]")).toHaveAttribute("data-bot", "muse", { timeout: 7000 });
  await expect(page.locator(".walker[data-lead]")).toHaveAttribute("data-zone", "table");
  await expect(page.locator(".in-use")).toHaveAttribute("data-tool", "brush");
  await button(page, "End scene").tap();
  await expect(page.locator("[data-keepsake]")).toHaveCount(0);
  await expect(button(page, "Run")).toBeVisible();
});

test("the clock stops offstage and resumes the same step, even in reduced motion", async ({ page }) => {
  const origin = new Date("2026-01-02T10:00:00Z");
  await page.clock.install({ time: origin });
  await page.clock.pauseAt(new Date(origin.getTime() + 2000));
  await page.goto("/#office");
  const room = page.locator(".room");
  await page.getByRole("combobox").selectOption("garden");
  await button(page, "Run").tap();
  await expect(room).toHaveAttribute("data-step", "0");
  expect(await room.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
  await page.clock.fastForward(3000);
  await goToView(page, "Talk to R2-T3");
  await page.clock.fastForward(20_000);
  await goToView(page, "The Office");
  await expect(room).toHaveAttribute("data-step", "0");
  await page.clock.fastForward(1450);
  await expect(room).toHaveAttribute("data-step", "1");
  await button(page, "Pause scene").tap();
  await page.clock.fastForward(8000);
  await expect(room).toHaveAttribute("data-step", "1");
  await button(page, "Resume scene").tap();
  for (const next of ["2", "3", "4"]) {
    await page.clock.fastForward(4400);
    await expect(room).toHaveAttribute("data-step", next);
  }
  await expect(page.locator(".miniature .bloom")).toHaveCount(3);
  await page.clock.fastForward(4900);
  await expect(page.locator('[data-keepsake="garden"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-keepsake="garden"]')).toBeVisible();
  await button(page, "View keepsakes").tap();
  await expect(page.getByRole("dialog", { name: "Workshop keepsakes" })).toBeVisible();
  await button(page, "Watch again").tap();
  await expect(room).toHaveAttribute("data-project", "garden");
  await expect(room).toHaveAttribute("data-step", "0");
});

test("custom prompts can queue, replay without resending, and share a scene with the menu", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    // The datapad reads the serving machine's load. That one request carries nothing from the page.
    if (request.method() === "GET" && pathname === "/api/hud/host" && !search) return;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) calls.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("combobox").selectOption("write");
  await expect(page.getByRole("textbox")).toBeFocused();
  const hint = page.getByRole("status").filter({ hasText: "Grow a tiny garden" });
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("Flow");
  await send(page, "Dot, make a birthday card");
  const watch = page.getByRole("button", { name: "Watch in The Office" });
  await expect(watch).toHaveCount(1);
  await send(page, "Dot, plan a wedding");
  await expect(watch).toHaveCount(2);
  await watch.first().tap();
  await expect(page.locator(".run-caption")).toContainText("1 queued");
  const lead = page.locator(".bubble[data-featured=true]");
  await expect(lead).toContainText(/birthday card/i);
  await button(page, "Next scene").tap();
  await expect(lead).toContainText(/wedding/i);
  await button(page, "End scene").tap();
  await goToView(page, "Talk to R2-T3");
  await watch.first().tap();
  await expect(lead).toContainText(/birthday card/i);
  await button(page, "End scene").tap();
  await goToView(page, "Talk to R2-T3");
  await expect(page.locator(".message.you")).toHaveCount(2);
  await send(page, "Launch a tiny rocket");
  await expect(watch).toHaveCount(3);
  await watch.last().tap();
  await expect(page.locator(".room")).toHaveAttribute("data-project", "rocket");
  await expect(page.locator(".walker[data-crew=true]")).toHaveCount(4);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/birthday|wedding/i);
  expect(calls).toEqual([]);
});

test("the phone preview keeps sample threads separate from the local studio", async ({ page }) => {
  await page.goto("/");
  await button(page, "Switch to daylight").tap();
  await page.getByRole("combobox").selectOption("print");
  await goToView(page, "Threads");
  const view = page.getByRole("tabpanel", { name: "Threads" });
  await expect(view.getByText("Sample data · Read only")).toBeVisible();
  await expect(button(page, "T3 preview")).toBeVisible();
  for (const term of ["gemini", "Google"]) {
    await view.getByRole("searchbox").fill(term);
    await expect(view.locator("summary")).toHaveCount(1);
    await expect(view.locator("summary")).toContainText("Run the browser tests");
    await expect(view.locator("summary")).toContainText("Gemini");
  }
  await view.getByRole("searchbox").fill("iPhone");
  await expect(view.getByRole("heading", { name: /1 of 6/ })).toBeVisible();
  await view.locator("summary").tap();
  await view.getByRole("button", { name: "Watch in The Office" }).tap();
  await expect(button(page, "T3 preview")).toBeVisible();
  await expect(page.locator(".watching")).toContainText("Fix the iPhone layout");
  await expect(page.locator(".watching")).toContainText("Sample · Read only");
  await expect(button(page, "Run")).toHaveCount(0);
  await button(page, "Back to studio").tap();
  await expect(button(page, "Local simulator")).toBeVisible();
  await expect(button(page, "Run")).toBeVisible();
  await expect(button(page, "Switch to northern lights")).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveValue("print");
  await goToView(page, "Threads");
  await goToView(page, "Talk to R2-T3");
  await page.getByRole("textbox").fill("Dot, design a surprise");
  await page.goBack();
  await expect(view.getByRole("searchbox")).toHaveValue("iPhone");
  await expect(view).not.toContainText("surprise");
  await page.goForward();
  await expect(page.getByRole("textbox")).toHaveValue("Dot, design a surprise");
});

test("pausing the sole assignee preserves queued prompts and the current step", async ({ page }) => {
  await page.goto("/#talk");
  const watch = page.getByRole("button", { name: "Watch in The Office" });
  await send(page, "Dot, plan the cabin trip");
  await expect(watch).toHaveCount(1);
  await send(page, "Dot, write a packing list");
  await expect(watch).toHaveCount(2);
  await watch.first().tap();
  const caption = page.locator(".run-caption");
  await actor(page, "Dot").tap();
  await button(page, "Pause").tap();
  await button(page, "Close").tap();
  await expect(caption).toContainText("1 queued");
  await expect(caption).toContainText("Resume Dot");
  await button(page, "Resume Dot in details").tap();
  await button(page, "Resume").tap();
  await button(page, "Close").tap();
  await expect(page.locator(".bubble[data-featured=true]")).toContainText(/cabin trip/i);
  await button(page, "Next scene").tap();
  await expect(page.locator(".bubble[data-featured=true]")).toContainText(/packing list/i);
});

test("choosing a different receipt then returning does not replay the first step", async ({ page }) => {
  const origin = new Date("2026-01-02T10:00:00Z");
  await page.clock.install({ time: origin });
  await page.clock.pauseAt(new Date(origin.getTime() + 1000));
  await page.goto("/#talk");
  const watch = page.getByRole("button", { name: "Watch in The Office" });
  await send(page, "Dot, draft a menu");
  await page.clock.fastForward(1000);
  await expect(watch).toHaveCount(1);
  await send(page, "Muse, design new icons");
  await page.clock.fastForward(1000);
  await expect(watch).toHaveCount(2);
  await watch.first().tap();
  await page.clock.fastForward(3900);
  await goToView(page, "Talk to R2-T3");
  await watch.last().tap();
  await expect(page.locator(".bubble[data-featured=true]")).toContainText(/icons/i);
  await button(page, "Next scene").tap();
  await expect(page.locator(".bubble[data-featured=true]")).toContainText(/menu/i);
  await page.clock.fastForward(550);
  await expect(page.locator(".room")).toHaveAttribute("data-step", "1");
});

test("a personal stack survives reload and follows a sample without connecting to a tool", async ({ page }) => {
  const outbound: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== "http://127.0.0.1:4194" || request.method() !== "GET") outbound.push(request.url());
  });
  await page.goto("/");
  const rail = page.getByRole("group", { name: "Office equipment" });
  const dialog = page.getByRole("dialog", { name: "My stack" });
  await rail.getByRole("button", { name: "Google Flow" }).tap();
  await page.getByRole("dialog", { name: "Office projector" }).getByRole("button", { name: "My stack" }).tap();
  const link = dialog.getByRole("link", { name: /Open Google Flow/ });
  await expect(link).toHaveAttribute("href", "https://flow.google.com/");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await button(page, "Change tool").tap();
  await button(page, "Name my own").tap();
  await dialog.getByLabel("Tool name").fill("My telescope");
  await button(page, "Telescope").tap();
  await button(page, "Place tool").tap();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await button(page, "Close my stack").tap();
  await page.reload();
  await expect(rail.getByRole("button", { name: "My telescope" })).toHaveAttribute("data-machine", "scope");
  await goToView(page, "Threads");
  await page.getByRole("searchbox").fill("Gemini");
  await page.locator("summary:visible").tap();
  await page.getByRole("button", { name: "Watch in The Office" }).tap();
  await expect(page.locator(".roster:visible")).toContainText("Gemini");
  await expect(page.locator(".walker[data-following]")).toHaveAttribute("data-model", "gemini");
  await rail.getByRole("button", { name: "My telescope" }).tap();
  await expect(dialog.getByText(/local scene/)).toHaveCount(0);
  await button(page, "Remove").tap();
  await dialog.locator(".tool-library").getByRole("button", { name: "Google Flow" }).tap();
  await button(page, "Close my stack").tap();
  await button(page, "Back to studio").tap();
  await expect(rail.getByRole("button", { name: "Google Flow" })).toBeVisible();
  expect(outbound).toEqual([]);
});

test("the projector rolls a local screening and the clock stops while arranging tools", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  const room = page.locator(".room");
  await button(page, "Google Flow").tap();
  // Let React reveal the lazy projector before freezing the scene clock.
  const sample = page.getByRole("button", { name: /Watch the office short/ });
  await expect(sample).toBeVisible();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  await sample.tap();
  await expect(room).toHaveAttribute("data-project", "film");
  await page.clock.fastForward(3100);
  await button(page, "My stack").tap();
  await page.clock.fastForward(24_000);
  await button(page, "Close my stack").tap();
  await expect(room).toHaveAttribute("data-step", "0");
  await page.clock.fastForward(1400);
  await expect(room).toHaveAttribute("data-step", "1");
  await page.clock.fastForward(4400);
  await page.clock.fastForward(4400);
  await expect(room.locator(".walker[data-lead]")).toHaveAttribute("data-zone", "nook");
  await expect(room.locator(".tool-shelf [data-lit]")).toHaveAttribute("data-machine", "projector");
  await page.clock.fastForward(4400);
  await expect(room.locator(".screening .film-screen")).toBeVisible();
  await expect(room.locator(".popcorn")).toBeVisible();
  await page.clock.fastForward(8400);
  await expect(room.locator('[data-keepsake="film"]')).toBeVisible();
});

test("the studio fits small phones, rotation and tablet layouts", async ({ page }) => {
  await page.goto("/");
  for (const [width, height] of [[320,568],[375,667],[568,320],[844,390],[768,1024],[1366,768]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.locator(".floor").evaluate((element) => {
      const rect = element.querySelector(".room")!.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      return rect.width > 240 && rect.bottom <= box.bottom + 1 && rect.right <= box.right + 1 &&
        element.scrollHeight <= element.clientHeight + 1 && document.documentElement.scrollWidth <= innerWidth;
    }), { message: `Room must fit ${width} × ${height}` }).toBe(true);
    await expect(button(page, "Run")).toBeInViewport({ ratio: .98 });
    // A translated 44px walker can have a 43.99998px floating-point rect.
    const undersized = await page.locator("button:visible,select:visible").evaluateAll((items) =>
      items.filter((node) => node instanceof HTMLElement && (node.offsetWidth < 44 || node.offsetHeight < 44))
        .map((node) => node.outerHTML.slice(0, 100)));
    expect(undersized, `${width} × ${height}`).toEqual([]);
    const covered = await page.locator(".stack-switch,.sky-toggle,.tool-shelf button").evaluateAll((items) =>
      items.filter((node) => {
        const rect = node.getBoundingClientRect();
        return !node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }).map((node) => node.getAttribute("aria-label")));
    expect(covered, `Blocked controls at ${width} × ${height}`).toEqual([]);
  }
});
