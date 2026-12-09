import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the host sees event stats and a guest does not", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'stats-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Stats party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const hostPage = host.url();
  const path = new URL(await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;

  await page.goto(path);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: PNG },
    { name: "b.png", mimeType: "image/png", buffer: PNG },
  ]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await expect(page.locator("#stats")).toHaveCount(0);

  await host.goto(hostPage);
  await expect(host.getByRole("heading", { name: "Stats", exact: true })).toBeVisible();
  await expect(host.locator("#stat-guests")).toHaveText("1");
  await expect(host.locator("#stat-photos")).toHaveText("2");
  await expect(host.locator("#stats")).toContainText("Cleo · 2 photos");
  await expect(host.locator("#stats svg.hours")).toBeVisible();
});
