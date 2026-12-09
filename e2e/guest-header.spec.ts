import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

test("guest header keeps photos above the fold and lets guests change their name", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'header-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Header party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  await expect(page.locator("#counter")).toHaveText("001");
  await expect(page.locator("#dateline")).toContainText("Fri 15 Jan 2027 · ");
  await expect(page.getByText("Expires")).toHaveCount(0);
  await expect(page.locator("#manage")).toHaveCount(0);
  const tile = await page.locator("button.open").first().boundingBox();
  expect(tile!.y + tile!.height).toBeLessThanOrEqual(VIEWPORT.height);

  await page.locator("#me").click();
  await page.locator("#me-sheet").getByLabel("Your name").fill("Dana");
  await page.locator("#me-sheet").getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#me")).toHaveText("D");

  await host.goto(new URL(link).pathname);
  await expect(host.locator("#manage")).toBeVisible();
  await expect(host.locator("#download-all")).toBeVisible();
});
