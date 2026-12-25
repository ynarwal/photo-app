import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const MATERIAL = "rgba(248, 248, 248, 0.92)";

test.use({ viewport: VIEWPORT });

test("sign-in page has the top bar", async ({ page }) => {
  await page.goto("/login");
  const wordmark = page.getByRole("banner").locator("a.wordmark");
  await expect(wordmark).toHaveText("everyone.camera");
  await expect(wordmark).toHaveAttribute("href", "/");
  expect((await wordmark.boundingBox())!.y).toBeLessThan(30);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("host creates an event from a sheet and sees it under the band, expired events are stamped", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'band-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const old = `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('band-${RUN}@example.com', 'Old ${RUN}', '2026-01-01', 'oldtoken${RUN}', 1000, 2000)`;
  runSql(old);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");
  await expect(host.locator(".appbar")).toHaveCSS("background-color", MATERIAL);
  await expect(host.locator(".row-wrap", { hasText: `Old ${RUN}` }).locator(".stamp")).toHaveText("Expired");

  await host.getByRole("link", { name: "New event" }).click();
  const sheet = host.locator("#new-sheet");
  await expect(sheet).toBeVisible();
  await expect(host).toHaveURL(/\/host$/);
  await sheet.getByLabel("Event name").fill(`Sheet party ${RUN}`);
  await sheet.getByLabel("Date").fill("2027-01-15");
  await sheet.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.locator(".appbar")).toHaveCSS("background-color", MATERIAL);

  await host.goto("/host");
  await expect(host.locator(".row-wrap", { hasText: `Sheet party ${RUN}` }).locator(".plan")).toHaveText("Free");
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test("the new event form starts with no date and won't create an event until one is picked", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'today-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT, timezoneId: "Pacific/Kiritimati" });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();

  await host.goto("/host/new");
  await expect(host.getByLabel("Date")).toHaveValue("");
  await host.getByLabel("Event name").fill(`Undated ${RUN}`);
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/new$/);
  await expect(host.getByLabel("Date")).toBeFocused();
  await host.getByLabel("Date").fill("2031-05-06");
  await expect(host.getByLabel("Date")).toHaveValue("2031-05-06");

  await host.goto("/host");
  await host.getByRole("link", { name: "Create an event" }).click();
  await expect(host.locator("#new-sheet").getByLabel("Date")).toHaveValue("");
  await context.close();
});

test("on desktop the list has a labelled New event button, the email sits in the band, and /host/new still works", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `desk-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: { width: 1020, height: 700 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");
  await expect(host.locator(".who")).toHaveText(email);
  await expect(host.locator(".appbar .who")).toHaveCount(0);
  await expect(host.getByRole("link", { name: "New event" })).toHaveCount(0);
  await host.getByRole("link", { name: "Create an event" }).click();
  const sheet = host.locator("#new-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("link and a QR code");
  await sheet.getByLabel("Event name").fill(`Desk ${RUN}`);
  await sheet.getByLabel("Date").fill("2027-01-15");
  await sheet.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  await host.goto("/host/new");
  await expect(host.getByLabel("Event name")).toBeVisible();
  await expect(host.getByRole("button", { name: "Create event" })).toBeVisible();
  await context.close();
});
