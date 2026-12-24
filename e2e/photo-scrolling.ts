import { randomBytes } from "node:crypto";
import { expect, type Page } from "./test";
import { createEvent } from "./photo-journey";
import { runSql, type TestServer } from "./worker";

// How the grid behaves under a scrolling finger. Each e2e/phone-*-scrolling.spec.ts runs these steps on its own device.

const PHOTO_COUNT = 120;
const SCREENS_AHEAD = 2.5;
const FIRST_ROW = 3;
const FIRST_PHOTOS = 12;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

type HeldPhoto = { place: number; sent: Promise<void> };

async function openGrid(page: Page, server: TestServer, photoCount: number, held?: HeldPhoto): Promise<void> {
  const path = createEvent(server);
  const token = path.split("/").at(-1)!;
  const prefix = randomBytes(4).toString("hex");
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${photoCount})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${prefix}-' || i, (SELECT id FROM events WHERE share_token = '${token}'), 'Cleo', 'image/jpeg', 1000 + i FROM n`,
    server.index,
  );
  await page.route("**/thumb*", async (route) => {
    if (held && route.request().url().includes(`${prefix}-${photoCount + 1 - held.place}/`)) await held.sent;
    await route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });
  await page.goto(path, { waitUntil: held ? "commit" : "load" });
  await expect(page.locator("#grid figure")).toHaveCount(photoCount);
}

const openFullGrid = (page: Page, server: TestServer, held?: HeldPhoto) => openGrid(page, server, PHOTO_COUNT, held);

function screensLoadedAhead(page: Page): Promise<number> {
  return page.evaluate(() => {
    const loaded = [...document.querySelectorAll<HTMLImageElement>("#grid img.thumb")].filter((img) => img.complete && img.naturalWidth > 0);
    const lowest = Math.max(0, ...loaded.map((img) => img.closest("figure")!.getBoundingClientRect().bottom));
    return (lowest - innerHeight) / innerHeight;
  });
}

export async function thumbnailsLoadAhead(page: Page, server: TestServer): Promise<void> {
  await openFullGrid(page, server);
  await expect.poll(() => screensLoadedAhead(page)).toBeGreaterThan(SCREENS_AHEAD);
}

function thumbsAsked(page: Page): Set<string> {
  const asked = new Set<string>();
  page.on("request", (request) => {
    if (request.url().includes("/thumb")) asked.add(request.url());
  });
  return asked;
}

// The page tells a slow connection by how long the server's reply took.
async function pretendSlowConnection(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const entries = performance.getEntriesByType.bind(performance);
    performance.getEntriesByType = (type) => (type === "navigation" ? [{ requestStart: 0, responseStart: 300 } as PerformanceNavigationTiming] : entries(type));
  });
}

export async function firstRowLoadsAloneWhenSlow(page: Page, server: TestServer): Promise<void> {
  let sendPhoto = () => {};
  const asked = thumbsAsked(page);
  await pretendSlowConnection(page);
  await openFullGrid(page, server, { place: 1, sent: new Promise((resolve) => (sendPhoto = resolve)) });
  await expect(page.locator("#grid img.thumb.loaded")).toHaveCount(FIRST_ROW - 1);
  await expect(page.locator("#grid img.thumb").nth(FIRST_ROW)).toBeHidden();
  expect(asked.size).toBe(FIRST_ROW);
  sendPhoto();
  await expect.poll(() => screensLoadedAhead(page)).toBeGreaterThan(SCREENS_AHEAD);
}

export async function fewPhotosHoldNothingBack(page: Page, server: TestServer): Promise<void> {
  await pretendSlowConnection(page);
  for (const photoCount of [1, FIRST_ROW + 2]) {
    await openGrid(page, server, photoCount);
    await expect(page.locator("html")).not.toHaveAttribute("data-photos");
    await expect(page.locator("#grid img.thumb.loaded")).toHaveCount(photoCount);
  }
}

// The first visit has its styles in the page, so it is drawn even when the stylesheet can't be fetched.
export async function firstPhotosLoadAlone(page: Page, server: TestServer): Promise<void> {
  let sendPhoto = () => {};
  const asked = thumbsAsked(page);
  await page.route("**/assets/styles.*", (route) => route.abort());
  await openFullGrid(page, server, { place: FIRST_PHOTOS, sent: new Promise((resolve) => (sendPhoto = resolve)) });
  await expect(page.locator("#grid img.thumb.loaded")).toHaveCount(FIRST_PHOTOS - 1);
  await expect(page.locator("#roll")).toHaveCSS("display", "grid");
  await expect(page.locator("#grid img.thumb").nth(FIRST_PHOTOS)).toBeHidden();
  expect(asked.size).toBe(FIRST_PHOTOS);
  sendPhoto();
  await expect.poll(() => screensLoadedAhead(page)).toBeGreaterThan(SCREENS_AHEAD);
}

export async function headerShrinksWithoutMovingPhotos(page: Page, server: TestServer): Promise<void> {
  await openFullGrid(page, server);
  const band = page.locator("#top");
  const placeOnPage = () => page.locator("#grid figure").first().evaluate((tile) => tile.getBoundingClientRect().top + scrollY);
  const before = await placeOnPage();
  await page.evaluate(() => scrollTo(0, 200));
  await expect(band).toHaveClass(/compact/);
  expect(Math.abs((await placeOnPage()) - before)).toBeLessThan(1);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(band).not.toHaveClass(/compact/);
  expect(Math.abs((await placeOnPage()) - before)).toBeLessThan(1);
}

export async function tilesAreSquareBeforeTheyAreDrawn(page: Page, server: TestServer): Promise<void> {
  await openFullGrid(page, server);
  const { width, height } = await page.locator("#grid figure").last().evaluate((tile) => tile.getBoundingClientRect().toJSON() as DOMRect);
  expect(Math.abs(height - width)).toBeLessThan(1);
}

export async function scrollingStopsThePhotoLoading(page: Page, server: TestServer): Promise<void> {
  await page.route("**/photos/*/display*", () => {});
  await openFullGrid(page, server);
  const tile = page.locator("#grid button.open").first();
  const isDisplayCopy = (request: { url(): string }) => request.url().includes("/display");
  const started = page.waitForRequest(isDisplayCopy);
  await tile.dispatchEvent("pointerdown");
  await started;
  const stopped = page.waitForEvent("requestfailed", isDisplayCopy);
  await tile.dispatchEvent("pointercancel");
  await stopped;
}

// The photo tapped is the lowest one in full view, close to the bar of buttons for the chosen photos.
export async function selectingLeavesThePageStill(page: Page, server: TestServer, tap: (x: number, y: number) => Promise<void>): Promise<void> {
  await openFullGrid(page, server);
  await page.locator("#select-toggle").click();
  const tiles = page.locator("#grid button.open");
  const placeOnPage = () => page.evaluate(() => new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(scrollY)))));
  for (const start of [0, 900]) {
    await page.evaluate((y) => scrollTo(0, y), start);
    await placeOnPage();
    const index = await tiles.evaluateAll((all) => {
      const barTop = document.querySelector("#selectbar")!.getBoundingClientRect().top;
      const next = all.findIndex((tile) => tile.getBoundingClientRect().bottom > barTop);
      scrollBy(0, Math.ceil(all[next]!.getBoundingClientRect().bottom - barTop));
      return next;
    });
    const before = await placeOnPage();
    const tile = tiles.nth(index);
    const { x, y, width, height } = (await tile.boundingBox())!;
    await tap(x + width / 2, y + height / 2);
    await expect(tile).toHaveAttribute("aria-pressed", "true");
    expect(await placeOnPage()).toBe(before);
    // Playwright's own click first brings the photo into view the way a page asks for it, which a tap never does.
    await tile.click();
    await expect(tile).toHaveAttribute("aria-pressed", "false");
    expect(await placeOnPage()).toBe(before);
  }
}

export async function arrowKeysStayClearOfTheBar(page: Page, server: TestServer): Promise<void> {
  await openFullGrid(page, server);
  await page.locator("#select-toggle").click();
  for (let row = 0; row < 6; row++) {
    await page.keyboard.press("ArrowDown");
    const covered = await page.evaluate(() => document.activeElement!.getBoundingClientRect().bottom - document.querySelector("#selectbar")!.getBoundingClientRect().top);
    expect(covered).toBeLessThanOrEqual(0);
  }
}
