import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const COBALT = "rgb(31, 79, 216)";

test.use({ viewport: VIEWPORT });

test("sign-in page has the cobalt band", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator(".appbar")).toHaveCSS("background-color", COBALT);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("host creates an event from a sheet and sees it under the band, expired events are stamped", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'band-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const old = `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('band-${RUN}@example.com', 'Old ${RUN}', '2026-01-01', 'oldtoken${RUN}', 1000, 2000)`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", old]);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");
  await expect(host.locator(".appbar")).toHaveCSS("background-color", COBALT);
  await expect(host.locator("a.row", { hasText: `Old ${RUN}` }).locator(".stamp")).toHaveText("Expired");

  await host.getByRole("link", { name: "New event" }).click();
  const sheet = host.locator("#new-sheet");
  await expect(sheet).toBeVisible();
  await expect(host).toHaveURL(/\/host$/);
  await sheet.getByLabel("Event name").fill(`Sheet party ${RUN}`);
  await sheet.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.locator(".appbar")).toHaveCSS("background-color", COBALT);

  await host.goto("/host");
  await expect(host.locator("a.row", { hasText: `Sheet party ${RUN}` }).locator(".left")).toContainText("days left");
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test("on desktop the list has a labelled New event button, the email sits in the band, and /host/new still works", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `desk-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: { width: 1020, height: 700 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");
  await expect(host.locator(".appbar .who")).toHaveText(email);
  await expect(host.locator("a.fab")).toBeHidden();
  await host.getByRole("link", { name: "New event" }).click();
  const sheet = host.locator("#new-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("link and a QR code");
  await sheet.getByLabel("Event name").fill(`Desk ${RUN}`);
  await sheet.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  await host.goto("/host/new");
  await expect(host.getByLabel("Event name")).toBeVisible();
  await expect(host.getByRole("button", { name: "Create event" })).toBeVisible();
  await context.close();
});
