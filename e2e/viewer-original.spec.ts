import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function newEvent(label: string): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('original-${label}-${RUN}@example.com', 'Original ${label} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  return token;
}

test("a 2560x1440 screen gets the original in the viewer", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 2560, height: 1440 }, hasTouch: false, isMobile: false, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(`/e/${newEvent("big")}`);
  await joinAs(page, "Big Bea");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  const originalRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/original")) originalRequests.push(request.url());
  });
  await page.locator("button.open").first().click();
  await expect(page.locator("#full")).toHaveAttribute("src", /\/original$/);
  expect(originalRequests.length).toBeGreaterThan(0);
  await context.close();
});

test("a phone does not request the original just by opening a photo", async ({ page }) => {
  await page.goto(`/e/${newEvent("phone")}`);
  await joinAs(page, "Pia");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  const originalRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/original")) originalRequests.push(request.url());
  });
  await page.locator("button.open").first().click();
  await expect(page.locator("#full")).toHaveAttribute("src", /\/display$/);
  // The original would be asked for once the display copy is on screen.
  await expect.poll(() => page.locator("#full").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.locator("#slide-full")).not.toHaveClass(/loading/);
  expect(originalRequests).toEqual([]);
});
