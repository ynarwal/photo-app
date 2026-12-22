import { randomBytes } from "node:crypto";
import { type CDPSession, expect, type Page } from "./test";
import { createEvent } from "./photo-journey";
import { runSql, type TestServer } from "./worker";

// Moving between photos in the viewer. Each e2e/phone-*-swiping.spec.ts runs these steps on its own device.

const PHOTO_COUNT = 9;
const HOLD_MS = 500;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const IMAGE = { status: 200, contentType: "image/png", body: PNG };

async function openFirstPhoto(page: Page, server: TestServer, slowPhotos: number[] = []): Promise<void> {
  const path = createEvent(server);
  const token = path.split("/").at(-1)!;
  const prefix = randomBytes(4).toString("hex");
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${PHOTO_COUNT})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at, width, height) SELECT '${prefix}-' || i, (SELECT id FROM events WHERE share_token = '${token}'), 'Cleo', 'image/jpeg', 1000 - i, 900, 1200 FROM n`,
    server.index,
  );
  const isSlow = (url: string) => slowPhotos.some((i) => url.includes(`${prefix}-${i}/`));
  await page.route("**/thumb*", (route) => route.fulfill(IMAGE));
  await page.route("**/original*", (route) => route.fulfill(IMAGE));
  await page.route("**/display*", (route) => (isSlow(route.request().url()) ? undefined : route.fulfill(IMAGE)));
  await page.goto(path);
  await expect(page.locator("#grid button.open")).toHaveCount(PHOTO_COUNT);
  await page.locator("#grid button.open").first().click();
  await expectOpenPhoto(page, 1);
}

async function expectOpenPhoto(page: Page, place: number): Promise<void> {
  await expect(page.locator("#position")).toHaveText(`${place} of ${PHOTO_COUNT}`);
}

export async function slowPhotoShowsItsOwnThumbnail(page: Page, server: TestServer): Promise<void> {
  const SLOW_PHOTO = 3;
  await openFirstPhoto(page, server, [SLOW_PHOTO]);
  await expect.poll(() => page.locator("#next-img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await page.keyboard.press("ArrowRight");
  await expectOpenPhoto(page, SLOW_PHOTO - 1);
  const standIn = page.locator("#slide-next .side-placeholder");
  await expect(standIn).toHaveAttribute("src", new RegExp(`-${SLOW_PHOTO}/thumb`));
  await expect(standIn).toHaveCSS("display", "block");
  await expect(page.locator("#next-img")).toHaveCSS("opacity", "0");
}

export async function turningThePhoneFitsAZoomedPhoto(page: Page, server: TestServer): Promise<void> {
  await openFirstPhoto(page, server);
  const stage = page.locator("#stage");
  const { width, height } = page.viewportSize()!;
  await page.touchscreen.tap(width / 4, height / 2);
  await page.touchscreen.tap(width / 4, height / 2);
  await expect(stage).toHaveAttribute("data-zoom", "2.5");
  await page.setViewportSize({ width: height, height: width });
  await expect(stage).toHaveAttribute("data-zoom", "1");
  await expect(page.locator("#full")).toHaveCSS("transform", "none");
  await expectOpenPhoto(page, 1);
}

// Real touches, which Playwright can send only to Chromium.
async function touch(cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number): Promise<void> {
  const touchPoints = x === undefined || y === undefined ? [] : [{ x, y }];
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
}

async function dragLeft(page: Page, cdp: CDPSession, share: number): Promise<void> {
  const { width, height } = page.viewportSize()!;
  const start = width * 0.9;
  const y = height / 2;
  const STEPS = 8;
  await touch(cdp, "touchStart", start, y);
  for (let i = 1; i <= STEPS; i++) await touch(cdp, "touchMove", start - (width * share * i) / STEPS, y);
}

// Long enough for a wrong step to have happened.
async function waitFor(page: Page, ms: number): Promise<void> {
  const from = await page.evaluate(() => performance.now());
  await page.waitForFunction(({ from, ms }) => performance.now() - from > ms, { from, ms });
}

export async function heldSwipeWaitsForTheFinger(page: Page, server: TestServer): Promise<void> {
  await openFirstPhoto(page, server);
  const cdp = await page.context().newCDPSession(page);
  await dragLeft(page, cdp, 0.8);
  await waitFor(page, HOLD_MS);
  await expectOpenPhoto(page, 1);
  await touch(cdp, "touchEnd");
  await expectOpenPhoto(page, 2);
}

// The next finger lands before the last slide has finished, as it does when someone flicks through photos.
async function mostOfTheWayTo(page: Page, place: number): Promise<void> {
  await page.waitForFunction((place) => {
    const MOST_OF_THE_WAY = 0.75;
    const stage = document.getElementById("stage")!;
    const openPlace = Number(document.getElementById("position")!.textContent!.split(" ")[0]);
    const start = document.getElementById("slide-prev")!.hidden ? 0 : stage.clientWidth;
    return openPlace >= place || stage.scrollLeft - start >= stage.clientWidth * MOST_OF_THE_WAY;
  }, place);
}

export async function quickSwipesEachMoveOnePhoto(page: Page, server: TestServer): Promise<void> {
  const SWIPES = 6;
  await openFirstPhoto(page, server);
  const cdp = await page.context().newCDPSession(page);
  for (let i = 1; i <= SWIPES; i++) {
    await dragLeft(page, cdp, 0.6);
    await touch(cdp, "touchEnd");
    await mostOfTheWayTo(page, i + 1);
  }
  await expectOpenPhoto(page, SWIPES + 1);
  await waitFor(page, HOLD_MS);
  await expectOpenPhoto(page, SWIPES + 1);
}
