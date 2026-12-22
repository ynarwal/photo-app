import { expect, type Page, type Request } from "./test";
import { joinAs } from "./join";
import { closeHomeScreenOffer, createEvent, expectAllAdded, expectZipHolds, fingerprints, takeShots, type Shot } from "./photo-journey";
import { catchShares, lastShared, shareCount } from "./share-sheet";
import { DIRECT_SERVER, STORAGE_URL } from "./worker";

// Photos that go straight to storage, as on the live site. The storage is the stand-in in e2e/storage/worker.ts.

export const STORAGE_TIMEOUT_MS = 90_000;
const FILES_PER_PHOTO = 3;

function watchUploads(page: Page): { toStorage: () => number; throughWorker: () => number } {
  const requests: Request[] = [];
  page.on("request", (request) => requests.push(request));
  const isToStorage = (request: Request) => request.method() === "PUT" && request.url().startsWith(STORAGE_URL);
  const isThroughWorker = (request: Request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/photos");
  return {
    toStorage: () => requests.filter(isToStorage).length,
    throughWorker: () => requests.filter(isThroughWorker).length,
  };
}

async function breakStorage(page: Page): Promise<void> {
  await page.route(`${STORAGE_URL}/**`, (route) => route.abort());
}

async function openAsGuest(page: Page): Promise<string> {
  const path = createEvent(DIRECT_SERVER);
  await page.goto(path);
  await joinAs(page, "Cleo");
  return path;
}

export async function sendStraightToStorage(page: Page): Promise<void> {
  const shots = await takeShots(page);
  const uploads = watchUploads(page);
  const path = await openAsGuest(page);
  await page.locator("#pick").setInputFiles(shots);
  await expectAllAdded(page, shots.length);
  expect(uploads.toStorage()).toBe(shots.length * FILES_PER_PHOTO);
  expect(uploads.throughWorker()).toBe(0);
  await expectZipHolds(page, path, shots);
}

export async function loseStoragePartway(page: Page): Promise<void> {
  const shots = await takeShots(page);
  const uploads = watchUploads(page);
  const path = await openAsGuest(page);
  await page.locator("#pick").setInputFiles(shots.slice(0, 1));
  await expectAllAdded(page, 1);
  expect(uploads.throughWorker()).toBe(0);

  await breakStorage(page);
  await page.locator("#pick").setInputFiles(shots.slice(1));
  await expectAllAdded(page, shots.length);
  expect(uploads.throughWorker()).toBe(shots.length - 1);
  await expectZipHolds(page, path, shots);
}

async function shareFirstPhoto(page: Page): Promise<Buffer> {
  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.locator("#download").click();
  await expect.poll(() => shareCount(page)).toBe(1);
  const [photo] = await lastShared(page);
  return photo!;
}

async function addOneToShare(page: Page): Promise<Shot> {
  await catchShares(page);
  await closeHomeScreenOffer(page);
  const [shot] = await takeShots(page, 1);
  await openAsGuest(page);
  await page.locator("#pick").setInputFiles(shot!);
  await expectAllAdded(page, 1);
  return shot!;
}

export async function shareFromStorage(page: Page): Promise<void> {
  const shot = await addOneToShare(page);
  const read = page.waitForRequest((request) => request.method() === "GET" && request.url().startsWith(STORAGE_URL));
  const shared = await shareFirstPhoto(page);
  await read;
  expect(fingerprints([shared])).toEqual(fingerprints([shot.buffer]));
}

export async function shareWithStorageDown(page: Page): Promise<void> {
  const shot = await addOneToShare(page);
  await breakStorage(page);
  expect(fingerprints([await shareFirstPhoto(page)])).toEqual(fingerprints([shot.buffer]));
}
