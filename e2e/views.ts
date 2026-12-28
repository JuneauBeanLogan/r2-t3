import type { Page } from "@playwright/test";

type View = "The Office" | "Talk to R2-T3" | "Activity" | "Threads";

export function viewsButton(page: Page) {
  return page.getByRole("button", { name: "Views", exact: true });
}

export async function goToView(page: Page, name: View) {
  await viewsButton(page).tap();
  await page.getByRole("tab", { name, exact: true }).tap();
}
