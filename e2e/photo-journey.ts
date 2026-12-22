import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, type Browser, type Download, type Page } from "./test";
import { joinAs } from "./join";
import { runSql, type TestServer } from "./worker";
import { zipFiles } from "./zip-files";

// What a guest does with photos on any phone. Each e2e/phone-*.spec.ts runs these steps on its own device.

export const JOURNEY_TIMEOUT_MS = 120_000;
const UPLOAD_TIMEOUT_MS = 60_000;

const CAMERA_SHOTS = [
  { name: "wide.jpg", width: 4032, height: 3024 },
  { name: "tall.jpg", width: 3024, height: 4032 },
  { name: "small.jpg", width: 1600, height: 1200 },
];

type Shot = { name: string; mimeType: string; buffer: Buffer };

function createEvent(server: TestServer): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('phones@example.com', 'Phones', '2027-01-15', '${token}', ${Date.now()})`,
    server.index,
  );
  return `/e/${token}`;
}

// JPEGs as big as a phone camera's, each with its own pattern so no two are the same photo.
async function takeShots(page: Page): Promise<Shot[]> {
  const shots: Shot[] = [];
  for (const { name, width, height } of CAMERA_SHOTS) {
    const base64 = await page.evaluate(
      async (size) => {
        const canvas = document.createElement("canvas");
        canvas.width = size.width;
        canvas.height = size.height;
        const context = canvas.getContext("2d")!;
        for (let i = 0; i < 3000; i++) {
          context.fillStyle = `hsl(${Math.random() * 360} 70% 50%)`;
          context.fillRect(Math.random() * size.width, Math.random() * size.height, 120, 90);
        }
        const url = canvas.toDataURL("image/jpeg", 0.9);
        canvas.width = 0;
        return url.split(",")[1]!;
      },
      { width, height },
    );
    shots.push({ name, mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") });
  }
  return shots;
}

async function expectAllAdded(page: Page, count: number): Promise<void> {
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(count, { timeout: UPLOAD_TIMEOUT_MS });
  await expect(page.locator("#grid figure.uploading")).toHaveCount(0);
}

async function addPhotos(page: Page, path: string): Promise<Shot[]> {
  const shots = await takeShots(page);
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(shots);
  await expectAllAdded(page, shots.length);
  return shots;
}

function fingerprints(files: Buffer[]): string[] {
  return files.map((file) => `${file.length} bytes, ${createHash("sha256").update(file).digest("hex")}`).sort();
}

async function savedFile(download: Download): Promise<Buffer> {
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
  expect(fingerprints(await downloadZip(page, path))).toEqual(originals);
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
  expect(fingerprints(await downloadZip(otherGuest, path))).toEqual(originals);
}
