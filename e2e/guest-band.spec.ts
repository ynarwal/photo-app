import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const COBALT = "rgb(31, 79, 216)";
const GOLD = "rgb(255, 186, 0)";
const LIVE = "rgb(15, 182, 172)";
const LIGHT_FG = "rgb(27, 27, 27)";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

async function newEventLink(browser: Browser, label: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'band-${label}-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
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
  await joinAs(page, "Cleo");

  const band = page.locator("#top");
  await expect(band).toHaveCSS("border-top-color", COBALT);
  await expect(band).toHaveCSS("border-top-width", "4px");
  const box = await band.boundingBox();
  expect(box!.x).toBe(0);
  expect(box!.width).toBe(VIEWPORT.width);
  await expect(page.locator("#counter")).toHaveText("000");
  await expect(page.locator("#counter")).toHaveCSS("color", LIGHT_FG);
  await expect(page.locator("#top .live-dot")).toHaveCSS("background-color", LIVE);
  await expect(page.locator("#top .count-word")).toHaveText("photos");
  await expect(page.locator("#empty")).toBeVisible();
  await expect(page.locator("#empty")).toContainText("Tap the + button below to add the first one.");
  await expect(page.locator("#dateline")).not.toContainText("days left");

  const shutter = page.getByRole("button", { name: "Add photos" });
  await expect(shutter).toBeInViewport();
  await expect(shutter).toHaveCSS("background-color", GOLD);
  const s = await shutter.boundingBox();
  expect(s!.width).toBe(72);
  expect(Math.abs(s!.x + s!.width / 2 - VIEWPORT.width / 2)).toBeLessThan(2);
});

test("a long event name is cut to two lines at the top and one line when compact", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'band-long-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  const name = `A very long event name that keeps going so we can see how the header copes on a small phone ${RUN}`;
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  await context.close();

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const files = Array.from({ length: 30 }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(30);

  const h1 = page.locator("#top h1");
  await expect(h1).toHaveText(name);
  const isCut = () => h1.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
  expect(await isCut()).toBe(true);
  const lineHeight = await h1.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  expect((await h1.boundingBox())!.height).toBeLessThanOrEqual(lineHeight * 2 + 1);

  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(page.locator("#top")).toHaveClass(/compact/);
  expect(await isCut()).toBe(true);
});

test("a 60 character name wraps to two lines at most at 320px and the counter stays clear of it", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'band-320-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  const name = `Wide Wonderful Mmmm Weekend Wedding Mmmm Wwww ${RUN}`.padEnd(60, "M").slice(0, 60);
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  await context.close();

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");

  const h1 = page.locator("#top h1");
  await expect(h1).toHaveText(name);
  const lineHeight = await h1.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  const title = (await h1.boundingBox())!;
  const counter = (await page.locator("#counter").boundingBox())!;
  expect(title.height).toBeLessThanOrEqual(lineHeight * 2 + 1);
  expect(title.y + title.height).toBeLessThanOrEqual(counter.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("the counter goes up after an upload and the grid is edge to edge", async ({ browser, page }) => {
  const link = await newEventLink(browser, "count");
  await page.goto(link);
  await joinAs(page, "Cleo");
  const files = ["a", "b", "c", "d"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(4);
  await expect(page.locator("#counter")).toHaveText("004");
  await expect(page.locator("#counter")).toHaveAttribute("aria-label", "4 photos");
  await expect(page.locator("#empty")).toBeHidden();

  const cols = await page.locator("#roll").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(cols).toBe(3);
  const grid = await page.locator("#roll").boundingBox();
  expect(grid!.x).toBe(0);
  expect(grid!.width).toBe(VIEWPORT.width);

  await page.setViewportSize({ width: 700, height: 740 });
  const wide = await page.locator("#roll").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(wide).toBe(4);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the counter jumps straight to the new number", async ({ browser, page }) => {
    const link = await newEventLink(browser, "reduced");
    await page.goto(link);
    await joinAs(page, "Cleo");
    await page.locator("#pick").setInputFiles(["a", "b", "c", "d"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: distinct(PNG) })));
    await expect(page.locator("button.open")).toHaveCount(4);
    await expect(page.locator("#counter")).toHaveText("004", { timeout: 100 });
  });
});

test.describe("light mode", () => {
  test.use({ colorScheme: "light" });

  test("keeps the band, shutter and counter and only lightens the body", async ({ browser, page }) => {
    const link = await newEventLink(browser, "light");
    await page.goto(link);
    await joinAs(page, "Cleo");
    await expect(page.locator("#top")).toHaveCSS("border-top-color", COBALT);
    await expect(page.locator("#counter")).toHaveCSS("color", LIGHT_FG);
    await expect(page.locator("#counter")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.getByRole("button", { name: "Add photos" })).toHaveCSS("background-color", GOLD);
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(248, 248, 248)");
  });
});
