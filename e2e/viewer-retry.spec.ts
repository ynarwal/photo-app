import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the viewer keeps the thumbnail and retries when the display copy fails", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'retry-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Retry party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-18");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  const requestTimes: number[] = [];
  await page.route("**/photos/*/display", (route) => {
    requestTimes.push(Date.now());
    if (requestTimes.length > 1) return route.continue();
    return route.abort();
  });
  await page.reload();
  // A synthetic click skips the pointerdown preload, so the viewer's own request is the one that fails.
  await page.locator("button.open").first().dispatchEvent("click");
  await expect(page.locator("#viewer")).toBeVisible();

  await expect.poll(() => requestTimes.length).toBe(1);
  await page.waitForTimeout(1000);
  await expect(page.locator("#slide-full")).toHaveClass(/loading/);
  await expect(page.locator("#full")).not.toHaveAttribute("src", /\/display$/);
  expect(requestTimes.length).toBe(1);

  await expect(page.locator("#slide-full")).not.toHaveClass(/loading/, { timeout: 10_000 });
  await expect(page.locator("#full")).toHaveAttribute("src", /\/display$/);
  expect(requestTimes.length).toBe(2);
  expect(requestTimes[1] - requestTimes[0]).toBeGreaterThanOrEqual(1500);
});
