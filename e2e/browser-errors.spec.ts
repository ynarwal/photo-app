import { expect, test } from "./test";

test.describe("a test that expects browser errors", () => {
  test.use({ expectedBrowserErrors: [/expected console failure/, /expected page failure/] });

  test("may log console.error and throw", async ({ page }) => {
    await page.goto("/health");
    await page.evaluate(() => {
      console.error("expected console failure");
      setTimeout(() => {
        throw new Error("expected page failure");
      });
    });
    await expect(page.locator("body")).toBeAttached();
  });
});
