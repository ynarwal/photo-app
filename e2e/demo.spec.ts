import { expect, test } from "./test";

test.use({ viewport: { width: 360, height: 740 } });

const SAMPLE_PHOTO_COUNT = 15;

test("a visitor taps Try a sample event on the landing page and sees the sample grid", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try a sample event" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByRole("heading", { name: "Maya & Theo's wedding" })).toBeVisible();
  await expect(page.locator("#grid button.open")).toHaveCount(SAMPLE_PHOTO_COUNT);
  const firstImage = page.locator("#grid button.open img").first();
  await expect(firstImage).toBeVisible();
  expect(await firstImage.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the phone preview on the landing page opens the sample event too", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Open the sample event" }).click();
  await expect(page).toHaveURL(/\/demo$/);
});

test("the sample's shutter explains it's a sample instead of opening the photo picker", async ({ page }) => {
  await page.goto("/demo");
  let pickerOpened = false;
  page.on("filechooser", () => { pickerOpened = true; });
  await page.getByRole("button", { name: "Add photos" }).click();
  const sheet = page.getByRole("dialog", { name: "This is a sample" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("This is a sample. Make your own event to add photos.");
  await expect(sheet.getByRole("link", { name: "Make your own event" })).toHaveAttribute("href", "/login");
  expect(pickerOpened).toBe(false);
  await sheet.getByRole("button", { name: "Keep looking" }).click();
  await expect(sheet).toBeHidden();
});

test("the sample grid ends with a Create an event button that opens sign-in", async ({ page }) => {
  await page.goto("/demo");
  const end = page.locator("#demo-end");
  await end.scrollIntoViewIfNeeded();
  await expect(end).toContainText("That's the sample. Your event looks like this.");
  await end.getByRole("link", { name: "Create an event" }).click();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
});

test("a visitor can open a sample photo, read its comments and like it", async ({ page }) => {
  await page.goto("/demo");
  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#who")).toHaveText("Priya");
  await expect(page.locator("#comments-btn-count")).toHaveText("2");
  const like = page.locator("#like-full");
  await expect(like.locator(".n")).toHaveText("12");
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like.locator(".n")).toHaveText("13");
});

test("the sample slideshow plays sample photos with the event name and QR corner", async ({ page }) => {
  await page.goto("/e/demo/slideshow");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator("#join .name")).toHaveText("Maya & Theo's wedding");
  await expect(page.locator("#join .qr svg")).toBeVisible();
  const photo = page.locator("#stage img.on").first();
  await expect(photo).toBeVisible();
  expect(await photo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("#empty")).toBeHidden();
});
