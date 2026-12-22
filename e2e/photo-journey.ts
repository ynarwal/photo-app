import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, type Browser, type Download, type Page } from "./test";
import { joinAs } from "./join";
import { runSql, type TestServer } from "./worker";
import { zipFiles } from "./zip-files";

// What a guest does with photos on any phone. Each e2e/phone-*.spec.ts runs these steps on its own device.

export const JOURNEY_TIMEOUT_MS = 120_000;
const UPLOAD_TIMEOUT_MS = 60_000;
const PATTERN_BLOCKS = 500;

const SHOT_SIZES = [
  { width: 4032, height: 3024 },
  { width: 3024, height: 4032 },
  { width: 1600, height: 1200 },
];

export type Shot = { name: string; mimeType: string; buffer: Buffer };

export function createEvent(server: TestServer): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('phones@example.com', 'Phones', '2027-01-15', '${token}', ${Date.now()})`,
    server.index,
  );
  return `/e/${token}`;
}

// JPEGs as big as a phone camera's, each with its own pattern so no two are the same photo.
export async function takeShots(page: Page, count = SHOT_SIZES.length): Promise<Shot[]> {
  const shots: Shot[] = [];
  for (let i = 0; i < count; i++) {
    const base64 = await page.evaluate(
      async (size) => {
        const canvas = document.createElement("canvas");
        canvas.width = size.width;
        canvas.height = size.height;
        const context = canvas.getContext("2d")!;
        for (let block = 0; block < size.blocks; block++) {
          context.fillStyle = `hsl(${Math.random() * 360} 70% 50%)`;
          context.fillRect(Math.random() * size.width, Math.random() * size.height, 120, 90);
        }
        const url = canvas.toDataURL("image/jpeg", 0.9);
        canvas.width = 0;
        return url.split(",")[1]!;
      },
      { ...SHOT_SIZES[i % SHOT_SIZES.length]!, blocks: PATTERN_BLOCKS },
    );
    shots.push({ name: `IMG_${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") });
  }
  return shots;
}

export async function expectAllAdded(page: Page, count: number, timeout = UPLOAD_TIMEOUT_MS): Promise<void> {
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(count, { timeout });
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
}

export async function addPhotos(page: Page, path: string): Promise<Shot[]> {
  const shots = await takeShots(page);
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(shots);
  await expectAllAdded(page, shots.length);
  return shots;
}

export function fingerprints(files: Buffer[]): string[] {
  return files.map((file) => `${file.length} bytes, ${createHash("sha256").update(file).digest("hex")}`).sort();
}

// The zip must hold exactly these photos, each once and byte for byte.
export async function expectZipHolds(page: Page, path: string, shots: Shot[]): Promise<void> {
  expect(fingerprints(await downloadZip(page, path))).toEqual(fingerprints(shots.map((shot) => shot.buffer)));
}

export async function savedFile(download: Download): Promise<Buffer> {
  return readFileSync(await download.path());
}

async function downloadEachPhoto(page: Page, path: string, count: number): Promise<Buffer[]> {
  const files: Buffer[] = [];
  for (let i = 0; i < count; i++) {
    await page.goto(path);
    await page.locator("#grid button.open").nth(i).click();
    await expect(page.locator("#viewer")).toBeVisible();
    const download = page.waitForEvent("download");
    await page.locator("#download").click();
    files.push(await savedFile(await download));
  }
  return files;
}

async function downloadZip(page: Page, path: string): Promise<Buffer[]> {
  await page.goto(path);
  await page.locator("#download-all").click();
  const download = page.waitForEvent("download");
  await page.locator("#download-start").click();
  return zipFiles(await savedFile(await download));
}

export async function addReloadAndDownload(page: Page, server: TestServer): Promise<void> {
  const path = createEvent(server);
  const shots = await addPhotos(page, path);
  const originals = fingerprints(shots.map((shot) => shot.buffer));
  await page.reload();
  await expectAllAdded(page, shots.length);
  expect(fingerprints(await downloadEachPhoto(page, path, shots.length))).toEqual(originals);
  await expectZipHolds(page, path, shots);
}

export async function leaveOncePhotosAreAdded(browser: Browser, page: Page, server: TestServer): Promise<void> {
  const path = createEvent(server);
  const shots = await addPhotos(page, path);
  await page.close();
  const originals = fingerprints(shots.map((shot) => shot.buffer));

  const otherPhone = await browser.newContext();
  await otherPhone.addCookies([{ name: "guest_name", value: "Bea", url: server.url }]);
  const otherGuest = await otherPhone.newPage();
  expect(fingerprints(await downloadEachPhoto(otherGuest, path, shots.length))).toEqual(originals);
  await expectZipHolds(otherGuest, path, shots);
}

// An iPhone offers "Add to Home Screen" after a guest's first upload. The guest closes it whenever it is in the way.
export async function closeHomeScreenOffer(page: Page): Promise<void> {
  await page.addLocatorHandler(page.locator("#install-sheet"), () => page.locator("#install-close").click());
}
