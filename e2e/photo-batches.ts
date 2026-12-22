import { expect, type Browser, type Page, type Request } from "./test";
import { joinAs } from "./join";
import { createEvent, expectAllAdded, expectZipHolds, takeShots } from "./photo-journey";
import { type TestServer } from "./worker";

// Many photos at once, on any phone. Each e2e/phone-*-batches.spec.ts runs these steps on its own device.

export const BATCH_TIMEOUT_MS = 240_000;
const BATCH_UPLOAD_TIMEOUT_MS = 150_000;

function isUpload(request: Request): boolean {
  return request.method() === "POST" && new URL(request.url()).pathname.endsWith("/photos");
}

export async function addBigBatch(page: Page, server: TestServer): Promise<void> {
  const path = createEvent(server);
  const shots = await takeShots(page, 20);
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(shots);
  await expectAllAdded(page, shots.length, BATCH_UPLOAD_TIMEOUT_MS);
  await expectZipHolds(page, path, shots);
}

export async function loseSignalHalfway(page: Page, server: TestServer): Promise<void> {
  const path = createEvent(server);
  const shots = await takeShots(page, 10);
  await page.goto(path);
  await joinAs(page, "Cleo");

  let uploadsStarted = 0;
  const halfway = page.waitForRequest((request) => isUpload(request) && ++uploadsStarted === 5, { timeout: BATCH_UPLOAD_TIMEOUT_MS });
  await page.locator("#pick").setInputFiles(shots);
  await halfway;
  await page.context().setOffline(true);
  await expect(page.locator("#status")).toHaveText(/waiting for signal/);
  expect(await page.locator("#grid figure.uploading").count()).toBeGreaterThan(0);

  await page.context().setOffline(false);
  await expectAllAdded(page, shots.length, BATCH_UPLOAD_TIMEOUT_MS);
  await expectZipHolds(page, path, shots);
}

export async function addFromSeveralGuests(browser: Browser, page: Page, server: TestServer): Promise<void> {
  const path = createEvent(server);
  const guests = [];
  for (const name of ["Ana", "Ben", "Cleo"]) {
    const phone = await browser.newContext();
    const guest = await phone.newPage();
    const shots = await takeShots(guest, 4);
    await guest.goto(path);
    await joinAs(guest, name);
    guests.push({ guest, shots });
  }

  await Promise.all(guests.map(({ guest, shots }) => guest.locator("#pick").setInputFiles(shots)));
  for (const { guest } of guests) {
    await expect(guest.locator("#grid figure.uploading")).toHaveCount(0, { timeout: BATCH_UPLOAD_TIMEOUT_MS });
  }

  const everyShot = guests.flatMap(({ shots }) => shots);
  await page.goto(path);
  await joinAs(page, "Dee");
  await expectAllAdded(page, everyShot.length);
  await expectZipHolds(page, path, everyShot);
}

export async function pickMoreWhileUploading(page: Page, server: TestServer): Promise<void> {
  const path = createEvent(server);
  const shots = await takeShots(page, 8);
  await page.goto(path);
  await joinAs(page, "Cleo");

  const firstUpload = page.waitForRequest(isUpload);
  await page.locator("#pick").setInputFiles(shots.slice(0, 4));
  await firstUpload;
  expect(await page.locator("#grid figure.uploading").count()).toBeGreaterThan(0);
  await page.locator("#pick").setInputFiles(shots.slice(4));

  await expectAllAdded(page, shots.length, BATCH_UPLOAD_TIMEOUT_MS);
  await expectZipHolds(page, path, shots);
}
