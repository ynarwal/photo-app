import { type Page } from "@playwright/test";

// A first-time guest taps the shutter, gives a name in the sheet, and the picker opens.
export async function joinAs(page: Page, name: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  const sheet = page.locator("#name-sheet");
  await sheet.getByLabel("Your name").fill(name);
  await sheet.getByRole("button", { name: "Save" }).click();
  await chooser;
}
