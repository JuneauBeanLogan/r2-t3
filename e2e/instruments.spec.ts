import { expect, test, type Locator } from "@playwright/test";
import { viewsButton } from "./views.ts";

test.use({ baseURL: "http://127.0.0.1:4194", viewport: { width: 390, height: 744 } });

// Use the artwork's position even while a different control holds pointer capture.
async function point(target: Locator, vertical = .5) {
  await expect(target).toBeVisible();
  const box = (await target.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height * vertical] as const;
}

test("the compass previews without switching and lets a thumb return to cancel", async ({ page }) => {
  await page.goto("/#office");
  const lens = viewsButton(page);
  const threads = page.getByRole("tab", { name: "Threads" });
  await page.mouse.move(...await point(lens));
  await page.mouse.down();
  await page.mouse.move(...await point(threads));
  await expect(threads).toHaveAttribute("data-pointed", "true");
  await expect(threads).toHaveAttribute("aria-selected", "false");
  await expect(page.locator(".peek")).toContainText("Sample data");
  await expect(page.locator(".peek")).toContainText("2 working · 2 alerts");
  await expect(page.getByRole("tabpanel", { name: "The Office" })).toBeVisible();
  await page.mouse.move(...await point(lens));
  await page.mouse.up();
  await expect(lens).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(/#office$/);
});

test("an off-center compass stroke commits the label under the finger", async ({ page }) => {
  await page.goto("/#office");
  const lens = viewsButton(page);
  const talk = page.getByRole("tab", { name: "Talk to R2-T3" });
  // From the top of the lens, the angle alone points toward the neighboring office.
  await page.mouse.move(...await point(lens, .1));
  await page.mouse.down();
  await page.mouse.move(...await point(talk.getByText("Talk", { exact: true })));
  await expect(talk).toHaveAttribute("data-pointed", "true");
  await expect(page).toHaveURL(/#office$/);
  await page.mouse.up();
  await expect(lens).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("tabpanel", { name: "Talk to R2-T3" })).toBeVisible();
});

test("a keyboard preview changes nothing until activation and Tab enters the selected view", async ({ page }) => {
  await page.goto("/#office");
  const lens = viewsButton(page);
  await lens.press("Enter");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Talk to R2-T3" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Activity" })).toBeFocused();
  await expect(page.locator(".peek")).toContainText("Activity");
  await expect(page.getByRole("tab", { name: "The Office" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(lens).toBeFocused();
  await expect(page).toHaveURL(/#office$/);

  await lens.press("Enter");
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Threads" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(lens).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("region", { name: "T3 threads" })).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/#office$/);
});

test("the phone thread overview leaves room for Views without covering a timestamp", async ({ page }) => {
  await page.goto("/#threads");
  const list = page.getByRole("region", { name: "T3 threads" });
  const rows = list.locator("summary");
  await expect(rows).toHaveCount(6);
  for (const [width, height] of [[375, 667], [390, 744], [393, 852]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const dates = await rows.locator("time").evaluateAll(times => times.map(t => t.getBoundingClientRect().bottom));
      const lens = await viewsButton(page).boundingBox();
      return dates.length === 6 && !!lens && Math.max(...dates) < lens.y;
    }).toBe(true);
    expect((await rows.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test("the office radio moves focus to the conversation without opening the keyboard", async ({ page }) => {
  await page.goto("/#office");
  await page.getByRole("button", { name: "Talk", exact: true }).press("Enter");
  await expect(page.getByRole("region", { name: "Conversation" })).toBeFocused();
});

test("tapping the laptop on a phone opens its owner's inspector", async ({ page }) => {
  await page.goto("/#office");
  const laptopLight = page.locator('.writing-desk[data-bot="dot"] .led');
  await page.touchscreen.tap(...await point(laptopLight));
  await expect(page.getByRole("dialog", { name: "Dot" })).toBeVisible();
});

test("scrubbing the film previews a look, commits on release and cancels off the strip", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto("/#office");
  // The shelf label must still be reachable above a nearby walker in landscape.
  await page.getByRole("button", { name: "Google Flow" }).getByText("Flow", { exact: true }).tap();
  await page.getByRole("button", { name: "Try an idea" }).tap();
  const film = page.getByRole("group", { name: "Visual style" });
  const style = (name: string) => film.getByRole("button", { name, exact: true });
  // Wait for the actual illustrated frame, which replaces the quick sketch.
  const sketch = page.locator(".wall-sketch .film-proof");
  const miniature = style("Miniature");

  await page.mouse.move(...await point(style("From my idea")));
  await page.mouse.down();
  await page.mouse.move(...await point(miniature));
  await expect(sketch).toHaveAttribute("data-look", "miniature");
  const print = await sketch.getAttribute("href");
  expect(print?.startsWith("data:image/jpeg;base64,")).toBe(true);
  await page.mouse.up();
  await expect(miniature).toHaveAttribute("aria-pressed", "true");

  await page.mouse.down();
  await page.mouse.move(...await point(style("Paper cutout")));
  await expect(sketch).toHaveAttribute("data-look", "paper");
  expect((await sketch.getAttribute("href")) !== print).toBe(true);
  await page.mouse.move(...await point(page.getByRole("heading", { name: "Office projector" })));
  await page.mouse.up();
  await expect(sketch).toHaveAttribute("data-look", "miniature");
  expect((await sketch.getAttribute("href")) === print).toBe(true);
  await expect(miniature).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Shape my prompt" }).tap();
  await expect(page.getByRole("textbox", { name: "Your Flow prompt" })).toHaveValue(/painted wood/);
});

test("starting a scene keeps the room and its compass in place", async ({ page }) => {
  await page.goto("/#office");
  const pick = page.getByRole("combobox", { name: "Choose a sample prompt" });
  const room = page.locator(".room");
  await pick.selectOption("print");
  const before = await room.boundingBox();
  const origin = await point(viewsButton(page));
  const box = (await pick.boundingBox())!;
  const run = page.getByRole("button", { name: "Run", exact: true });
  const edge = (await run.boundingBox())!;
  expect(edge.y + edge.height).toBeLessThanOrEqual(box.y + 1);
  await run.tap();
  await expect(room).toHaveAttribute("data-project", "print");
  await expect(page.getByRole("button", { name: "Pause scene" })).toBeVisible();
  expect(await room.boundingBox()).toEqual(before);
  expect(await point(viewsButton(page))).toEqual(origin);
});

test("reframing changes the guide on release and reset restores the exact prompt", async ({ page }) => {
  await page.goto("/#flow");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Try an idea").tap();
  await button("Shape my prompt").tap();
  const draft = page.getByRole("textbox", { name: "Your Flow prompt" });
  const original = await draft.inputValue();
  await button("See framing").tap();
  await page.mouse.move(...await point(button("Left third")));
  await page.mouse.down();
  await page.mouse.move(...await point(button("Right third")));
  await expect(button("Right third")).toHaveAttribute("aria-pressed", "true");
  await expect(draft).toHaveValue(original);
  await page.mouse.up();
  await expect(draft).toHaveValue(/on the right third/);
  await button("Center").press("Enter");
  await expect(draft).toHaveValue(/in the center of the frame/);
  await page.getByRole("button", { name: /Reset/ }).tap();
  await expect(draft).toHaveValue(original);
});
