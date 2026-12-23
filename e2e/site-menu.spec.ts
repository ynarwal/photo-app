import { expect, test, type Page } from "./test";

const PAGES = ["/", "/trips", "/pricing", "/gift", "/organisers", "/feedback", "/privacy", "/terms"];
const NAMES = ["Pricing", "Gift an event", "For organisers", "Sign in"];

function menuButton(page: Page) {
  return page.getByRole("button", { name: "Menu", exact: true });
}

function menuSheet(page: Page) {
  return page.getByRole("dialog", { name: "Menu" });
}

const fitsAcross = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("on a phone every marketing page opens the same menu, with no sideways scrolling", async ({ page }) => {
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 740 });
    for (const path of PAGES) {
      await page.goto(path);
      expect(await fitsAcross(page), `${path} at ${width}px`).toBe(true);
      await menuButton(page).click();
      const links = menuSheet(page).getByRole("link");
      await expect(links, path).toHaveCount(NAMES.length);
      for (const name of NAMES) await expect(menuSheet(page).getByRole("link", { name }), `${name} on ${path}`).toBeVisible();
      for (const link of await links.all()) expect((await link.boundingBox())?.height, path).toBeGreaterThanOrEqual(44);
      await menuSheet(page).getByRole("button", { name: "Close" }).click();
      await expect(menuSheet(page), path).toBeHidden();
    }
  }
});

test("the menu goes to a page and marks it as the one open", async ({ page }) => {
  await page.goto("/");
  await menuButton(page).click();
  await menuSheet(page).getByRole("link", { name: "Pricing" }).click();
  await expect(page).toHaveURL(/\/pricing$/);
  await menuButton(page).click();
  await expect(menuSheet(page).getByRole("link", { name: "Pricing" })).toHaveAttribute("aria-current", "page");
  await expect(menuSheet(page).getByRole("link", { name: "Gift an event" })).not.toHaveAttribute("aria-current");
});

test("the menu works by keyboard: it opens, holds the focus, and Escape gives it back", async ({ page }) => {
  await page.goto("/pricing");
  await menuButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(menuSheet(page)).toBeVisible();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const isBehind = await page.evaluate(() => document.activeElement !== document.body && !document.getElementById("site-menu")!.contains(document.activeElement));
    expect(isBehind, `Tab ${i + 1}`).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(menuSheet(page)).toBeHidden();
  await expect(menuButton(page)).toBeFocused();
});

test("tapping outside the menu closes it", async ({ page }) => {
  await page.goto("/pricing");
  await menuButton(page).click();
  await expect(menuSheet(page)).toBeVisible();
  await page.mouse.click(180, 40);
  await expect(menuSheet(page)).toBeHidden();
});

test("on a computer the links sit in the top row, with no Menu button", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const path of PAGES) {
    await page.goto(path);
    const row = page.locator(".brand").getByRole("navigation", { name: "Site" });
    await expect(row.getByRole("link"), path).toHaveText(NAMES);
    await expect(menuButton(page), path).toBeHidden();
    await expect(row.locator('[aria-current="page"]'), path).toHaveCount(["/pricing", "/gift", "/organisers"].includes(path) ? 1 : 0);
  }
  await page.locator(".brand").getByRole("link", { name: "Gift an event" }).click();
  await expect(page).toHaveURL(/\/gift$/);
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("the menu still opens, and goes to a page", async ({ page }) => {
    await page.goto("/privacy");
    await menuButton(page).click();
    await expect(menuSheet(page)).toBeVisible();
    await menuSheet(page).getByRole("link", { name: "Pricing" }).click();
    await expect(page).toHaveURL(/\/pricing$/);
  });
});
