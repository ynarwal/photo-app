import { readFileSync } from "node:fs";
import { expect, type Page, type Request, test } from "./test";
import { addClip as sendClip } from "./clips";
import { joinAs } from "./join";
import { closeHomeScreenOffer, createEvent, expectAllAdded, fingerprints } from "./photo-journey";
import { photoFile } from "./photo-formats";
import { type TestServer } from "./worker";

// What a guest does with videos in any browser. The clip specs for each phone and computer run these on their own device.
// Which videos a browser can decode or make smaller differs, so these check only what must hold in every one.

export const CLIP_TIMEOUT_MS = 90_000;
const ADDED_TIMEOUT_MS = 60_000;
export const TOO_LONG = "Videos can be up to 30 seconds. Trim it in your photos app and add it again.";

type Clip = { title: string; file: string; pickedAs: string; mimeType: string };

export const CLIPS: Clip[] = [
  { title: "an iPhone video filmed upright", file: "turned.mov", pickedAs: "IMG_1.MOV", mimeType: "video/quicktime" },
  { title: "an iPhone HEVC video", file: "hevc.mov", pickedAs: "IMG_2.MOV", mimeType: "video/quicktime" },
  { title: "an iPhone HDR video", file: "hlg.mov", pickedAs: "IMG_3.MOV", mimeType: "video/quicktime" },
  { title: "an Android video at 60 frames a second", file: "sixty.mp4", pickedAs: "VID_4.mp4", mimeType: "video/mp4" },
  { title: "a video without sound", file: "silent.mp4", pickedAs: "VID_5.mp4", mimeType: "video/mp4" },
  { title: "a WebM video", file: "vp9.webm", pickedAs: "screen.webm", mimeType: "video/webm" },
  { title: "a video whose type the browser doesn't know", file: "silent.mp4", pickedAs: "VID_6.MP4", mimeType: "" },
];

export function clipFile(file: string, name = file, mimeType = "") {
  return { name, mimeType, buffer: readFileSync(`e2e/clips/${file}`) };
}

export async function openAsGuest(page: Page, server: TestServer): Promise<string> {
  const path = createEvent(server);
  await closeHomeScreenOffer(page);
  await page.goto(path);
  await joinAs(page, "Cleo");
  return path;
}

export const isClipStart = (request: Request) => request.method() === "POST" && /\/clips$/.test(new URL(request.url()).pathname);

// The event's own address of the only photo or video in the grid, with the last part left off.
export async function sharedAt(page: Page): Promise<string> {
  const thumb = page.locator("#grid button.open img");
  await expect(thumb).toHaveAttribute("src", /\/thumb$/);
  return (await thumb.getAttribute("src"))!.replace(/thumb$/, "");
}

export async function addClip(page: Page, server: TestServer, clip: Clip): Promise<void> {
  const picked = clipFile(clip.file, clip.pickedAs, clip.mimeType);
  await openAsGuest(page, server);
  const starting = page.waitForRequest(isClipStart, { timeout: ADDED_TIMEOUT_MS });
  await page.locator("#pick").setInputFiles(picked);
  await starting;
  await expectAllAdded(page, 1, ADDED_TIMEOUT_MS);

  const address = await sharedAt(page);
  const original = await page.request.get(`${address}original`);
  expect(fingerprints([await original.body()])).toEqual(fingerprints([picked.buffer]));
  for (const still of ["thumb", "display"]) {
    const response = await page.request.get(address + still);
    expect(response.headers()["content-type"], still).toBe("image/jpeg");
  }
  const playable = await page.request.get(`${address}clip`);
  expect(playable.ok()).toBe(true);
  expect(playable.headers()["content-type"]).toMatch(/^video\//);
}

export async function refuseLongClip(page: Page, server: TestServer): Promise<void> {
  let started = 0;
  page.on("request", (request) => {
    if (isClipStart(request)) started++;
  });
  await openAsGuest(page, server);
  await page.locator("#pick").setInputFiles([clipFile("long.mp4", "party.mp4", "video/mp4"), { name: "a.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg") }]);
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1, { timeout: ADDED_TIMEOUT_MS });
  const refused = page.locator('#grid .uploading[data-state="failed"]');
  await expect(refused).toHaveCount(1, { timeout: ADDED_TIMEOUT_MS });
  await refused.locator("button.local").click();
  await expect(page.locator("#upload-sheet")).toContainText(TOO_LONG);
  await expect(page.locator("#unsent-retry")).toBeHidden();
  expect(started).toBe(0);
}

// The worker that prepares videos is kept from arriving, the way a slow connection would.
export async function addPhotoWhileClipWaits(page: Page, server: TestServer): Promise<void> {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/assets/clip-worker.*.js", async (route) => {
    await held;
    await route.continue();
  });
  await openAsGuest(page, server);
  await page.locator("#pick").setInputFiles([clipFile("silent.mp4", "VID_1.mp4", "video/mp4"), { name: "a.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg") }]);
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1, { timeout: ADDED_TIMEOUT_MS });
  const waiting = page.locator('#grid .uploading[data-state="preparing"]');
  await expect(waiting).toHaveCount(1);
  await expect(waiting.getByRole("img", { name: "Getting ready" })).toBeVisible();
  release();
  await expectAllAdded(page, 2, ADDED_TIMEOUT_MS);
}

// WebKit on Linux plays WebM only when the system has its decoder. Without one it must offer the download instead.
export async function playThenMoveOnAndClose(page: Page, server: TestServer): Promise<void> {
  const path = await openAsGuest(page, server);
  const older = await sendClip(page, path);
  const newer = await sendClip(page, path);
  await page.goto(path);
  await page.locator(`#grid button.open[data-id="${newer}"]`).click();
  const canPlay = await page.evaluate(() => document.createElement("video").canPlayType('video/webm; codecs="vp9"') !== "");
  const browser = page.context().browser()!.browserType().name();
  if (browser !== "webkit") expect(canPlay).toBe(true);
  test.info().annotations.push({ type: "video", description: canPlay ? "played" : "offered as a download" });

  const expectShown = async (id: string, place: string) => {
    await expect(page.locator("#position")).toHaveText(place);
    if (!canPlay) {
      await expect(page.getByRole("alert").filter({ hasText: "This device can’t play this video." })).toBeVisible();
      await expect(page.getByRole("link", { name: "Download video" })).toHaveAttribute("href", new RegExp(`/photos/${id}/`));
      return;
    }
    const video = page.locator(`#slide-full video.shown[src$="/photos/${id}/clip"]`);
    await expect(video).toHaveCount(1);
    // A browser may wait for a tap before it plays anything.
    await expect(async () => {
      if (await page.locator("#video-stopped").isVisible()) await page.getByRole("button", { name: "Play", exact: true }).click({ timeout: 1_000 });
      expect(await video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0.2);
    }).toPass({ timeout: 15_000 });
    await expect(video).toHaveCSS("opacity", "1");
    await expect(page.locator("#video-failed")).toBeHidden();
  };
  await expect(page.getByRole("dialog", { name: "Video" })).toBeVisible();
  await expectShown(newer, "1 of 2");
  // Only Chromium takes scripted fingers, so a scripted scroll stands in for the swipe.
  await page.locator("#stage").evaluate((el) => el.scrollBy({ left: el.clientWidth, behavior: "instant" }));
  await expectShown(older, "2 of 2");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(page.locator("#slide-full video[src]")).toHaveCount(0);
}
