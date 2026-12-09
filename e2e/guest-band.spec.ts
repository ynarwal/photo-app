import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const COBALT = "rgb(31, 79, 216)";
const YELLOW = "rgb(255, 210, 63)";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

async function newEventLink(browser: Browser, label: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'band-${label}-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Band ${label} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  await context.close();
  return new URL(link).pathname;
}

test("an empty event shows the band, a 000 counter and a line pointing at the shutter", async ({ browser, page }) => {
  const link = await newEventLink(browser, "empty");
  await page.goto(link);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();

  const band = page.locator("#top");
  await expect(band).toHaveCSS("background-color", COBALT);
  const box = await band.boundingBox();
  expect(box!.x).toBe(0);
  expect(box!.width).toBe(VIEWPORT.width);
  await expect(page.locator("#counter")).toHaveText("000");
  await expect(page.locator("#counter")).toHaveCSS("color", YELLOW);
  await expect(page.locator("#empty")).toBeVisible();
  await expect(page.locator("#empty")).toContainText("shutter");
  await expect(page.locator("#dateline")).toContainText("days left");

  const shutter = page.getByRole("button", { name: "Add photos" });
  await expect(shutter).toBeInViewport();
  await expect(shutter).toHaveCSS("background-color", YELLOW);
  const s = await shutter.boundingBox();
  expect(s!.width).toBe(72);
  expect(Math.abs(s!.x + s!.width / 2 - VIEWPORT.width / 2)).toBeLessThan(2);
});

test("the counter goes up after an upload and the grid is edge to edge", async ({ browser, page }) => {
  const link = await newEventLink(browser, "count");
  await page.goto(link);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  const files = ["a", "b", "c", "d"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: PNG }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(4);
  await expect(page.locator("#counter")).toHaveText("004");
  await expect(page.locator("#counter")).toHaveAttribute("aria-label", "4 photos");
  await expect(page.locator("#empty")).toBeHidden();

  const cols = await page.locator("#grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(cols).toBe(3);
  const grid = await page.locator("#grid").boundingBox();
  expect(grid!.x).toBe(0);
  expect(grid!.width).toBe(VIEWPORT.width);

  await page.setViewportSize({ width: 700, height: 740 });
  const wide = await page.locator("#grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(wide).toBe(4);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the counter jumps straight to the new number", async ({ browser, page }) => {
    const link = await newEventLink(browser, "reduced");
    await page.goto(link);
    await page.getByLabel("Your name").fill("Cleo");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator("#pick").setInputFiles(["a", "b", "c", "d"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: PNG })));
    await expect(page.locator("button.open")).toHaveCount(4);
    await expect(page.locator("#counter")).toHaveText("004", { timeout: 100 });
  });
});

test.describe("light mode", () => {
  test.use({ colorScheme: "light" });

  test("keeps the band, shutter and counter and only lightens the body", async ({ browser, page }) => {
    const link = await newEventLink(browser, "light");
    await page.goto(link);
    await page.getByLabel("Your name").fill("Cleo");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator("#top")).toHaveCSS("background-color", COBALT);
    await expect(page.locator("#counter")).toHaveCSS("color", YELLOW);
    await expect(page.locator("#counter")).toHaveCSS("background-color", "rgb(0, 0, 0)");
    await expect(page.getByRole("button", { name: "Add photos" })).toHaveCSS("background-color", YELLOW);
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(244, 245, 247)");
  });
});
