import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

test("a guest sees the host's cover and welcome note with the upload button above the fold", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'welcome-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Welcome party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await expect(page.locator(".banner")).toHaveCount(0);

  await host.reload();
  await host.getByLabel("Welcome note").fill("Thanks for coming!\nAdd your photos below.");
  await host.getByRole("button", { name: "Change" }).click();
  await host.locator("#cover-grid .tile").first().click();
  await expect(host.locator(".cover-preview")).toHaveAttribute("src", /thumb$/);

  await page.reload();
  await expect(page.locator(".banner")).toBeVisible();
  await expect(page.locator(".welcome")).toContainText("Thanks for coming!");
  await expect(page.locator(".welcome br")).toHaveCount(1);
  const add = await page.locator("#add").boundingBox();
  expect(add!.y + add!.height).toBeLessThanOrEqual(VIEWPORT.height);
});

test("the first grid row starts in the top 60% of the screen and a dismissed note stays hidden", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'welcome2-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: { width: 390, height: 705 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Cover strip ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-16");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.setViewportSize({ width: 390, height: 705 });
  await page.goto(path);
  await joinAs(page, "Dana");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);

  await host.reload();
  await host.getByLabel("Welcome note").fill("Welcome to our weekend! ".repeat(6).slice(0, 140));
  await host.getByRole("button", { name: "Change" }).click();
  await host.locator("#cover-grid .tile").first().click();
  await expect(host.locator(".cover-preview")).toHaveAttribute("src", /thumb$/);

  await page.reload();
  await expect(page.locator(".banner")).toBeVisible();
  const banner = await page.locator(".banner").boundingBox();
  expect(banner!.width / banner!.height).toBeCloseTo(16 / 7, 1);
  const row = await page.locator("#grid figure").first().boundingBox();
  expect(row!.y).toBeLessThanOrEqual(705 * 0.6);

  await page.getByRole("button", { name: "Dismiss welcome note" }).click();
  await expect(page.locator(".welcome")).toBeHidden();
  await page.reload();
  await expect(page.locator(".welcome")).toBeHidden();
  await expect(page.locator(".banner")).toBeVisible();
});

test("the host event page shows one small cover preview and picks a cover from a sheet", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'welcome3-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Cover sheet ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-17");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Eve");
  const files = [1, 2, 3].map((n) => ({ name: `p${n}.png`, mimeType: "image/png", buffer: PNG }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("#grid figure")).toHaveCount(3);

  await host.reload();
  await expect(host.locator(".cover-row")).toContainText("No cover");
  await expect(host.locator("section.event img.cover-preview")).toHaveCount(0);
  await host.getByRole("button", { name: "Change" }).click();
  await expect(host.locator("#cover-grid .tile")).toHaveCount(3);
  await expect(host.locator("section.event img.cover-preview")).toHaveCount(0);
  await host.locator("#cover-grid .tile").first().click();
  await expect(host.locator("section.event img.cover-preview")).toHaveCount(1);

  await page.reload();
  await expect(page.locator(".banner")).toBeVisible();

  await host.getByRole("button", { name: "Change" }).click();
  await host.getByRole("button", { name: "No cover" }).click();
  await expect(host.locator("section.event img.cover-preview")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".banner")).toHaveCount(0);
});
