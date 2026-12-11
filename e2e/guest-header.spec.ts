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
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  await expect(page.locator("#counter")).toHaveText("001");
  await expect(page.locator("#dateline")).toContainText("Fri 15 Jan 2027 · ");
  await expect(page.getByText("Expires")).toHaveCount(0);
  await expect(page.locator("#manage")).toHaveCount(0);
  const tile = await page.locator("button.open").first().boundingBox();
  expect(tile!.y + tile!.height).toBeLessThanOrEqual(VIEWPORT.height);

  await page.locator("#menu-btn").click();
  await expect(page.locator("#select-toggle")).toBeVisible();
  await expect(page.locator("#download-all")).toBeVisible();
  await page.locator("#me").click();
  await page.locator("#me-sheet").getByLabel("Your name").fill("Dana");
  await page.locator("#me-sheet").getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#me")).toHaveAttribute("aria-label", "Change name, now Dana");

  await host.goto(new URL(link).pathname);
  await expect(host.locator("#manage")).toBeVisible();
  await expect(host.locator("#menu-btn")).toBeVisible();
});

test("the band clamps a long name, collapses to one short row on scroll and expands at the top", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'collapse-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Priya & Sam's Wedding Reception at the Old Boathouse ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const files = Array.from({ length: 30 }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: PNG }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(30);

  const band = page.locator("#top");
  const full = (await band.boundingBox())!.height;
  const lines = await page.locator("#top h1").evaluate((el) => {
    const s = getComputedStyle(el);
    return Math.round(el.getBoundingClientRect().height / parseFloat(s.lineHeight));
  });
  expect(lines).toBeLessThanOrEqual(2);

  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(band).toHaveClass(/compact/);
  await expect.poll(async () => (await band.boundingBox())!.height).toBeLessThan(72);
  await expect(page.locator("#counter")).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(band).not.toHaveClass(/compact/);
  await expect.poll(async () => (await band.boundingBox())!.height).toBeCloseTo(full, -1);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the band collapses without a transition", async ({ browser, page }) => {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'reduced-${RUN}@example.com', ${Date.now() + 3600_000})`;
    execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
    const context = await browser.newContext({ viewport: VIEWPORT });
    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    const host = await context.newPage();
    await host.goto("/host/new");
    await host.getByLabel("Event name").fill(`Reduced ${RUN}`);
    await host.getByLabel("Date").fill("2027-01-15");
    await host.getByRole("button", { name: "Create event" }).click();
    const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
    await page.goto(new URL(link).pathname);
    await joinAs(page, "Cleo");
    const files = Array.from({ length: 30 }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: PNG }));
    await page.locator("#pick").setInputFiles(files);
    // Other specs write to the shared local D1, so an upload can hit SQLITE_BUSY; retry those.
    const retry = page.getByRole("button", { name: "Retry" });
    await expect(async () => {
      for (const button of await retry.all()) await button.click();
      await expect(page.locator("button.open")).toHaveCount(30, { timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect(page.locator("#top")).toHaveClass(/compact/);
    await expect(page.locator("#top")).toHaveCSS("transition-duration", "0s");
    expect((await page.locator("#top").boundingBox())!.height).toBeLessThan(72);
  });
});
