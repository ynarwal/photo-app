import { expect, test } from "./test";

test.use({ viewport: { width: 360, height: 740 } });

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("sections below the hero start faded and fade in once scrolled to", async ({ page }) => {
    await page.goto("/");
    const faq = page.locator("section.faq");
    await expect(faq).toHaveClass(/fade/);
    await expect(faq).toHaveCSS("opacity", "0");
    await faq.scrollIntoViewIfNeeded();
    await expect(faq).toHaveCSS("opacity", "1");
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("every section is visible without scrolling", async ({ page }) => {
    await page.goto("/");
    const sections = page.locator("main > section");
    const count = await sections.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) await expect(sections.nth(i)).toHaveCSS("opacity", "1", { timeout: 100 });
    await expect(page.locator("section.fade")).toHaveCount(0);
  });
});
