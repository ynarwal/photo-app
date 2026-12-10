import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function createEvent(browser: import("@playwright/test").Browser, name: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'np-${name}-${RUN}@example.com', ${Date.now() + 3600000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`${name} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  return new URL(link).pathname;
}

test("new photos from others wait behind a button, and hidden pages don't check", async ({ browser, page }) => {
  const path = await createEvent(browser, "NewPhotosA");
  const otherPath = await createEvent(browser, "NewPhotosB");

  await page.goto(path);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);

  const other = await browser.newPage();
  await other.goto(otherPath);
  await joinAs(other, "Bruno");
  await other.locator("#pick").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: PNG });
  await expect(other.locator("button.open")).toHaveCount(1);

  const guest = await browser.newPage();
  await guest.goto(path);
  await joinAs(guest, "Cleo");

  const checks: string[] = [];
  page.on("request", (r) => r.url().includes("/slideshow/photos") && checks.push(r.url()));
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await guest.locator("#pick").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: PNG });
  await expect(guest.locator("button.open")).toHaveCount(1);
  await page.waitForTimeout(18000);
  expect(checks).toHaveLength(0);
  await expect(page.locator("#new-photos")).toBeHidden();

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const button = page.locator("#new-photos");
  await expect(button).toBeVisible({ timeout: 20000 });
  await expect(button).toHaveText("1 new photo");
  await expect(page.locator("button.open")).toHaveCount(1);
  await button.click();
  await expect(page.locator("button.open")).toHaveCount(2);
  await expect(button).toBeHidden();
});
