import { expect, test } from "./test";

test.use({ viewport: { width: 360, height: 740 } });

test("the bottom bar never covers what the keyboard is on", async ({ page }) => {
  await page.goto("/");
  const barIsShowing = () => page.locator(".sticky-bar").isVisible();
  const hiddenPart = () =>
    page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>(".sticky-bar")!;
      const focused = document.activeElement!;
      if (bar.hidden || bar.contains(focused)) return 0;
      return Math.max(0, focused.getBoundingClientRect().bottom - bar.getBoundingClientRect().top);
    });

  const lastQuestion = page.locator(".faq summary").last();
  let stopsWithBar = 0;
  await page.locator("section.screen-show").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Send photo 1" }).focus();
  while (!(await lastQuestion.evaluate((question) => question === document.activeElement))) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => document.activeElement!.textContent!.trim() || document.activeElement!.id);
    await expect.poll(hiddenPart, name).toBe(0);
    if (await barIsShowing()) stopsWithBar += 1;
    expect(stopsWithBar, "the last question is never reached").toBeLessThan(80);
  }
  expect(stopsWithBar).toBeGreaterThan(5);
});
