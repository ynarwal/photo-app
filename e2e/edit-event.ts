import { expect, type Page } from "./test";

export const editButton = (page: Page) => page.getByRole("button", { name: "Edit event" });
export const doneButton = (page: Page) => page.getByRole("button", { name: "Done" });
export const toast = (page: Page) => page.locator("#toast");

export async function startEditing(page: Page) {
  await editButton(page).click();
  await expect(page.getByText("Tap anything outlined")).toBeVisible();
  await expect(doneButton(page)).toBeFocused();
}

export async function openMore(page: Page) {
  await page.getByRole("button", { name: /^More settings/ }).click();
  const more = page.getByRole("dialog", { name: "More settings" });
  await expect(more).toBeVisible();
  return more;
}
