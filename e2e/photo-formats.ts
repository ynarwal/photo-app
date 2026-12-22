import { readFileSync } from "node:fs";
import { expect, type Page } from "./test";
import { joinAs } from "./join";
import { closeHomeScreenOffer, createEvent, expectAllAdded, fingerprints, savedFile, type Shot } from "./photo-journey";
import { type TestServer } from "./worker";
import { zipFiles } from "./zip-files";

// Every photo format the app takes, in any browser. The phone and computer specs run these on their own device.

type Format = { title: string; file: string; pickedAs: string; mimeType: string; shape: "wide" | "tall"; savedAs: RegExp; isConverted: boolean };

const kept = { isConverted: false, shape: "wide" } as const;
const converted = { isConverted: true, savedAs: /\.jpg$/ } as const;

export const FORMATS: Format[] = [
  { title: "a JPEG", file: "plain.jpg", pickedAs: "IMG_1.JPG", mimeType: "image/jpeg", savedAs: /\.jpg$/, ...kept },
  { title: "a progressive JPEG", file: "progressive.jpg", pickedAs: "web.jpeg", mimeType: "image/jpeg", savedAs: /\.jpg$/, ...kept },
  { title: "a JPEG taken with the phone turned", file: "turned.jpg", pickedAs: "IMG_2.jpg", mimeType: "image/jpeg", savedAs: /\.jpg$/, ...kept, shape: "tall" },
  { title: "a PNG screenshot", file: "photo.png", pickedAs: "Screenshot.png", mimeType: "image/png", savedAs: /\.png$/, ...kept },
  { title: "a WebP", file: "photo.webp", pickedAs: "saved.webp", mimeType: "image/webp", savedAs: /\.webp$/, ...kept },
  { title: "an AVIF", file: "photo.avif", pickedAs: "saved.avif", mimeType: "image/avif", savedAs: /\.avif$/, ...kept },
  { title: "a GIF", file: "photo.gif", pickedAs: "saved.gif", mimeType: "image/gif", savedAs: /\.gif$/, ...kept },
  { title: "an iPhone HEIC", file: "photo.heic", pickedAs: "IMG_3.HEIC", mimeType: "image/heic", shape: "wide", ...converted },
  { title: "an iPhone HEIC taken with the phone turned", file: "turned.heic", pickedAs: "IMG_4.HEIC", mimeType: "image/heic", shape: "tall", ...converted },
  { title: "a HEIC whose type the browser doesn't know", file: "photo.heic", pickedAs: "IMG_5.heic", mimeType: "", shape: "wide", ...converted },
];

// Each photo is four squares: red, green, blue and yellow, from the top left.
const CORNERS = [
  [208, 48, 48],
  [48, 160, 64],
  [48, 80, 208],
  [224, 192, 48],
];

// The app draws small copies in Display P3 and labels them so. Playwright's Firefox has colour correction off, unlike a real one, and shows these.
export const UNCORRECTED_P3_CORNERS = [
  [192, 63, 56],
  [83, 158, 76],
  [55, 79, 200],
  [219, 193, 79],
];
const COLOUR_TOLERANCE = 40;
const FORMAT_UPLOAD_TIMEOUT_MS = 30_000;

export function photoFile(name: string): Buffer {
  return readFileSync(`e2e/photos/${name}`);
}

// For each square, its colour in the middle, near both outer edges and near the photo's centre.
export type Look = { shape: string; squares: number[][][] };
export type Region = { x: number; y: number; width: number; height: number };
const WHOLE: Region = { x: 0, y: 0, width: 1, height: 1 };

// Decodes an image in the page, so a sideways, blank or black photo, or one with a border, shows up. The region is in fractions of the image.
export async function lookAt(page: Page, bytes: Buffer, mimeType: string, region = WHOLE): Promise<Look> {
  return page.evaluate(
    async ({ base64, type, area }) => {
      const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type });
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const colourAt = (x: number, y: number) => {
        const left = Math.floor((area.x + x * area.width) * bitmap.width);
        const top = Math.floor((area.y + y * area.height) * bitmap.height);
        return [...context.getImageData(left, top, 1, 1).data.slice(0, 3)];
      };
      const spots = [
        [0.25, 0.25],
        [0.03, 0.25],
        [0.25, 0.03],
        [0.4, 0.4],
      ] as const;
      const squareAt = (isRight: boolean, isBottom: boolean) => spots.map(([x, y]) => colourAt(isRight ? 1 - x : x, isBottom ? 1 - y : y));
      return {
        shape: bitmap.width > bitmap.height ? "wide" : "tall",
        squares: [squareAt(false, false), squareAt(true, false), squareAt(false, true), squareAt(true, true)],
      };
    },
    { base64: bytes.toString("base64"), type: mimeType, area: region },
  );
}

export function expectRightColours(look: Look, what: string, colours = CORNERS): void {
  const furthestOff = Math.max(...look.squares.flatMap((spots, i) => spots.flatMap((colour) => colour.map((value, channel) => Math.abs(value - colours[i]![channel]!)))));
  expect(furthestOff, `${what} has the right colours out to its edges, not ${JSON.stringify(look.squares)}`).toBeLessThan(COLOUR_TOLERANCE);
}

function expectRightLook(look: Look, format: Format, what: string): void {
  expect(look.shape, `${what} has the right shape`).toBe(format.shape);
  expectRightColours(look, what);
}

export async function addAndDownloadFormat(page: Page, server: TestServer, format: Format): Promise<void> {
  const picked = photoFile(format.file);
  await closeHomeScreenOffer(page);
  await page.goto(createEvent(server));
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles({ name: format.pickedAs, mimeType: format.mimeType, buffer: picked });
  await expectAllAdded(page, 1, FORMAT_UPLOAD_TIMEOUT_MS);

  const photo = page.locator("#grid button.open");
  const thumb = photo.locator("img");
  await expect(thumb).toHaveAttribute("src", /\/thumb$/);
  const thumbPath = (await thumb.getAttribute("src"))!;
  for (const copy of ["thumb", "display"]) {
    const response = await page.request.get(thumbPath.replace(/thumb$/, copy));
    expectRightLook(await lookAt(page, await response.body(), "image/jpeg"), format, `The ${copy} copy`);
  }

  await photo.click();
  await expect(page.locator("#viewer")).toBeVisible();
  const downloading = page.waitForEvent("download");
  await page.locator("#download").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(format.savedAs);
  const saved = await savedFile(download);
  if (format.isConverted) expectRightLook(await lookAt(page, saved, "image/jpeg"), format, "The downloaded photo");
  else expect(fingerprints([saved])).toEqual(fingerprints([picked]));
}

const OVER_LIMIT_BYTES = 26 * 1024 * 1024;

// A guest's camera roll can hold files that will never upload. They must say so and leave the good photos alone.
export async function addGoodPhotosAmongBadFiles(page: Page, server: TestServer): Promise<void> {
  const good: Shot[] = [
    { name: "first.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg") },
    { name: "last.png", mimeType: "image/png", buffer: photoFile("photo.png") },
  ];
  const bad: Shot[] = [
    { name: "damaged.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg").subarray(0, 20) },
    { name: "empty.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") },
    { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a photo") },
    { name: "huge.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(OVER_LIMIT_BYTES) },
  ];
  const path = createEvent(server);
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([good[0]!, ...bad, good[1]!]);
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(good.length, { timeout: FORMAT_UPLOAD_TIMEOUT_MS });
  await expect(page.locator('#grid .uploading[data-state="failed"]')).toHaveCount(bad.length);
  await expect(page.locator("#grid .uploading")).toHaveCount(bad.length);

  const zip = await (await page.request.get(`${path}/photos.zip`)).body();
  expect(fingerprints(zipFiles(zip))).toEqual(fingerprints(good.map((photo) => photo.buffer)));
}
