import { expect, test } from "./test";

const throwUncaughtError = (page: import("./test").Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(() => {
          resolve();
          throw new Error("unexpected page failure");
        });
      }),
  );

// test.fail() passes only when the failOnBrowserErrors fixture really fails the test.
test.describe("a test that does not expect browser errors", () => {
  test("fails on console.error in the page fixture", async ({ page }) => {
    test.fail();
    await page.goto("/health");
    await page.evaluate(() => console.error("unexpected console failure"));
  });

  test("fails on an uncaught error in the page fixture", async ({ page }) => {
    test.fail();
    await page.goto("/health");
    await throwUncaughtError(page);
    await page.waitForTimeout(100);
  });

  test("fails on console.error in a browser.newContext() context", async ({ browser }) => {
    test.fail();
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/health");
    await page.evaluate(() => console.error("unexpected console failure"));
    await context.close();
  });

  test("fails on an uncaught error in a browser.newContext() context", async ({ browser }) => {
    test.fail();
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/health");
    await throwUncaughtError(page);
    await page.waitForTimeout(100);
    await context.close();
  });
});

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
