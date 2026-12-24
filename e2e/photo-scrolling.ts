import { randomBytes } from "node:crypto";
import { expect, type Page } from "./test";
import { createEvent } from "./photo-journey";
import { runSql, type TestServer } from "./worker";

// How the grid behaves under a scrolling finger. Each e2e/phone-*-scrolling.spec.ts runs these steps on its own device.

const PHOTO_COUNT = 120;
const SCREENS_AHEAD = 2.5;
const FIRST_PHOTOS = 12;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function openFullGrid(page: Page, server: TestServer, newestPhotoSent?: Promise<void>): Promise<void> {
  const path = createEvent(server);
  const token = path.split("/").at(-1)!;
  const prefix = randomBytes(4).toString("hex");
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${PHOTO_COUNT})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${prefix}-' || i, (SELECT id FROM events WHERE share_token = '${token}'), 'Cleo', 'image/jpeg', 1000 + i FROM n`,
    server.index,
  );
  await page.route("**/thumb*", async (route) => {
    if (route.request().url().includes(`${prefix}-${PHOTO_COUNT}/`)) await newestPhotoSent;
    await route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });
  await page.goto(path, { waitUntil: newestPhotoSent ? "commit" : "load" });
  await expect(page.locator("#grid figure")).toHaveCount(PHOTO_COUNT);
}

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

// The first visit has its styles in the page, so it is drawn even when the stylesheet can't be fetched.
export async function firstPhotosLoadAlone(page: Page, server: TestServer): Promise<void> {
  let sendNewestPhoto = () => {};
  const asked = new Set<string>();
  page.on("request", (request) => {
    if (request.url().includes("/thumb")) asked.add(request.url());
  });
  await page.route("**/assets/styles.*", (route) => route.abort());
  await openFullGrid(page, server, new Promise((resolve) => (sendNewestPhoto = resolve)));
  await expect(page.locator("#grid img.thumb.loaded")).toHaveCount(FIRST_PHOTOS - 1);
  await expect(page.locator("#roll")).toHaveCSS("display", "grid");
  await expect(page.locator("#grid img.thumb").nth(FIRST_PHOTOS)).toBeHidden();
  expect(asked.size).toBe(FIRST_PHOTOS);
  sendNewestPhoto();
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
