import { expect, test } from "./test";

test("the page behind the email's copy icon shows and copies the code", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await page.goto(new URL("/login/copy#012345", baseURL).href);
  await expect(page.getByText("012345", { exact: true })).toBeVisible();
  await page.evaluate(() => navigator.clipboard.writeText("something else"));
  await page.getByRole("button", { name: "Copy code" }).click();
  await expect(page.getByRole("status")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("012345");
  await context.close();
});

test("the copy page says when its link has no code", async ({ page }) => {
  await page.goto("/login/copy");
  await expect(page.getByText("There’s no code in this link.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy code" })).toBeHidden();
});
