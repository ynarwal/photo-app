import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 740 } });

test("the landing page leads to the sign-in page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "One link for everyone's photos." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Create an event" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("a returning host can tap Sign in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("the Create an event pill is visible without scrolling on a phone", async ({ page }) => {
  await page.goto("/");
  const box = await page.getByRole("link", { name: "Create an event" }).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(740);
});

test("the cobalt band is at the top and the mock-up comes before How it works", async ({ page }) => {
  await page.goto("/");
  const band = await page.locator("header.appbar").boundingBox();
  expect(band!.y).toBe(0);
  expect(band!.y + band!.height).toBeLessThanOrEqual(740);
  const phone = await page.locator(".phone").boundingBox();
  const how = await page.getByRole("heading", { name: "How it works" }).boundingBox();
  expect(phone!.y).toBeLessThan(how!.y);
});
