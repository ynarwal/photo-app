import { expect, test } from "./test";

test("the not-found page shows the wordmark in a material top bar and a Title label with a danger dot", async ({ page }) => {
  const res = await page.goto(`/e/${"0".repeat(32)}`);
  expect(res?.status()).toBe(404);
  const band = page.locator("header.band");
  await expect(band.locator(".wordmark")).toHaveText("everyone.camera");
  await expect(band.locator(".wordmark")).toHaveCSS("font-weight", "600");
  await expect(band.locator(".wordmark")).toHaveCSS("font-size", "17px");
  await expect(band).toHaveCSS("border-bottom-width", "1px");
  expect((await band.boundingBox())!.height).toBe(56);
  const label = page.locator(".label");
  await expect(label).toHaveText("Link not working");
  await expect(label).toHaveCSS("text-transform", "none");
  await expect(label).toHaveCSS("font-size", "20px");
  const dot = await label.evaluate((el) => getComputedStyle(el, "::before").width);
  expect(dot).toBe("8px");
  const home = page.getByRole("link", { name: "Go to the home page" });
  await expect(home).toHaveCSS("min-height", "52px");
  await expect(home).toHaveCSS("border-top-left-radius", "3px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the privacy and terms pages put the wordmark above a sentence-case Page title", async ({ page }) => {
  for (const [path, title] of [["/privacy", "Privacy"], ["/terms", "Terms"]] as const) {
    await page.goto(path);
    const wordmark = page.locator("header.band .wordmark");
    await expect(wordmark).toHaveText("everyone.camera");
    const bar = page.locator("header.band .brand");
    await expect(bar).toHaveCSS("border-bottom-width", "1px");
    await expect(bar).toHaveCSS("height", "60px");
    const heading = page.getByRole("heading", { level: 1, name: title });
    await expect(heading).toHaveCSS("text-transform", "none");
    await expect(heading).toHaveCSS("font-weight", "300");
    await expect(heading).toHaveCSS("font-size", "34px");
    await expect(page.locator("main h2").first()).toHaveCSS("font-size", "20px");
    await expect(page.locator(".updated")).toHaveCSS("font-size", "13px");
  }
});
