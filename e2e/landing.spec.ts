import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 740 } });

test("the sign-in pop-up shows an error, then Check your email, on the same URL", async ({ page }) => {
  let reply = { status: 502, json: { ok: false, message: "We couldn't send the email. Please try again." } };
  await page.route("**/login", (route) => (route.request().method() === "POST" ? route.fulfill(reply) : route.continue()));
  await page.goto("/");
  const url = page.url();
  await page.getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Sign in" });
  await sheet.getByLabel("Email").fill("host@example.com");
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(sheet.getByRole("alert")).toContainText("couldn't send");
  reply = { status: 200, json: { ok: true, message: "We sent you a sign-in link." } };
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(sheet.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(page.url()).toBe(url);
});

test("the landing page opens a sign-in pop-up", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "One link for everyone's photos." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Create an event" }).click();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login$/);
});

test("a returning host can tap Sign in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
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
