import { expect, type Download, type Page, type Route } from "./test";
import { joinAs } from "./join";
import { closeHomeScreenOffer, createEvent, expectAllAdded, fingerprints, savedFile, takeShots, type Shot } from "./photo-journey";
import { catchShares, lastShared, type Refusal, shareCount } from "./share-sheet";
import { type TestServer } from "./worker";

// Saving photos to the phone when something goes wrong on the way.

export const SAVING_TIMEOUT_MS = 90_000;
const ORIGINALS = /\/photos\/[^/]+\/original$/;

async function addPhotos(page: Page, server: TestServer, count: number, refusals: Refusal[] = []): Promise<Shot[]> {
  await catchShares(page, refusals);
  await closeHomeScreenOffer(page);
  const shots = await takeShots(page, count);
  await page.goto(createEvent(server));
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(shots);
  await expectAllAdded(page, count);
  return shots;
}

async function openFirstPhoto(page: Page): Promise<void> {
  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
}

async function expectSavedInstead(page: Page, shot: Shot): Promise<void> {
  const downloading = page.waitForEvent("download");
  await page.locator("#download").click();
  const download: Download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.jpg$/);
  expect(fingerprints([await savedFile(download)])).toEqual(fingerprints([shot.buffer]));
  expect(await shareCount(page)).toBe(0);
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#download")).not.toHaveAttribute("aria-busy", "true");
}

export async function saveWhenTheRequestFails(page: Page, server: TestServer): Promise<void> {
  const [shot] = await addPhotos(page, server, 1);
  await page.route(ORIGINALS, (route) => route.abort());
  await openFirstPhoto(page);
  await expectSavedInstead(page, shot!);
}

export async function saveWhenTheServerFails(page: Page, server: TestServer): Promise<void> {
  const [shot] = await addPhotos(page, server, 1);
  await page.route(ORIGINALS, (route) => route.fulfill({ status: 500, body: "Something went wrong" }));
  await openFirstPhoto(page);
  await expectSavedInstead(page, shot!);
}

// Half the photo arrives and then the connection drops, which no route can do, so the page's own fetch does it.
export async function saveWhenThePhotoIsCutOff(page: Page, server: TestServer): Promise<void> {
  await page.addInitScript(() => {
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await realFetch(input, init);
      const url = input instanceof Request ? input.url : String(input);
      if (!/\/photos\/[^/]+\/original$/.test(url)) return response;
      const bytes = new Uint8Array(await response.arrayBuffer());
      const half = bytes.slice(0, bytes.length / 2);
      let isHalfSent = false;
      const body = new ReadableStream({
        pull(controller) {
          if (isHalfSent) return controller.error(new TypeError("network error"));
          isHalfSent = true;
          controller.enqueue(half);
        },
      });
      return new Response(body, { status: response.status, headers: response.headers });
    };
  });
  const [shot] = await addPhotos(page, server, 1);
  await openFirstPhoto(page);
  await expectSavedInstead(page, shot!);
}

export async function saveWhenTheSheetIsRefused(page: Page, server: TestServer): Promise<void> {
  const [shot] = await addPhotos(page, server, 1, ["NotAllowedError"]);
  await openFirstPhoto(page);
  await expectSavedInstead(page, shot!);
}

export async function closeTheSheetThenSave(page: Page, server: TestServer): Promise<void> {
  const [shot] = await addPhotos(page, server, 1, ["AbortError"]);
  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  await openFirstPhoto(page);
  const button = page.locator("#download");
  const fetched = page.waitForResponse(ORIGINALS);
  await button.click();
  await fetched;
  await expect(button).not.toHaveAttribute("aria-busy", "true");
  expect(await shareCount(page)).toBe(0);

  await button.click();
  await expect.poll(() => shareCount(page)).toBe(1);
  expect(fingerprints(await lastShared(page))).toEqual(fingerprints([shot!.buffer]));
  expect(downloads).toHaveLength(0);
}

const SEVERAL = 3;

export async function shareSeveralAfterOneFails(page: Page, server: TestServer): Promise<void> {
  const shots = await addPhotos(page, server, SEVERAL);
  let originalsAsked = 0;
  const failTheSecond = (route: Route) => (++originalsAsked === 2 ? route.abort() : route.continue());
  await page.route(ORIGINALS, failTheSecond);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  for (let i = 0; i < SEVERAL; i++) await page.locator("#grid button.open").nth(i).click();
  const share = page.locator("#selected-share");
  await share.click();
  await expect(page.locator("#toast")).toHaveText("Couldn’t share the photos. Try again.");
  await expect(share).toBeEnabled();
  await expect(share).toHaveText("Share");
  expect(await shareCount(page)).toBe(0);
  await expect(page.locator('#grid button.open[aria-pressed="true"]')).toHaveCount(SEVERAL);

  await page.unroute(ORIGINALS, failTheSecond);
  await share.click();
  await expect.poll(() => shareCount(page)).toBe(1);
  expect(fingerprints(await lastShared(page))).toEqual(fingerprints(shots.map((shot) => shot.buffer)));
}

export async function saveWithNoSignal(page: Page, server: TestServer): Promise<void> {
  await addPhotos(page, server, 1);
  await openFirstPhoto(page);
  const event = page.url();
  await page.context().setOffline(true);
  const failed = page.waitForEvent("requestfailed", (request) => ORIGINALS.test(request.url()));
  await page.locator("#download").click();
  await failed;
  await expect(page.locator("#toast")).toBeVisible();
  await expect(page.locator("#viewer")).toBeVisible();
  expect(page.url()).toBe(event);
}
