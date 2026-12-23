import { expect, type Page, type Request } from "./test";
import { photoFile } from "./photo-formats";
import { expectAllAdded, fingerprints, savedFile } from "./photo-journey";
import { zipFiles } from "./zip-files";

// What a visitor does on the sample event. The specs run these steps on phones and computers, in each browser.

export const SAMPLE_TIMEOUT_MS = 90_000;
const SAMPLE_PHOTO_COUNT = 15;
const FILE_NAME = "aunt-margaret-secret.jpg";
const PHOTO = { name: FILE_NAME, mimeType: "image/jpeg", buffer: photoFile("plain.jpg") };
const SECOND_PHOTO = { name: "second-secret.png", mimeType: "image/png", buffer: photoFile("photo.png") };
const COMMENT = "Zanzibar <b>speech</b>";
const NEW_NAME = "Wilhelmina";
const VISITORS_WORDS = ["secret", "Zanzibar", NEW_NAME];

function watchRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on("request", (request) => requests.push(request));
  return requests;
}

async function expectNothingSent(requests: Request[]): Promise<void> {
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter((request) => request.method() !== "GET").map((request) => `${request.method()} ${request.url()}`)).toEqual([]);
  for (const request of requests) {
    const isInThePage = request.url().startsWith("blob:");
    const headers = isInThePage ? {} : await request.allHeaders();
    const sent = decodeURIComponent(`${request.url()} ${request.postData() ?? ""} ${headers["cookie"] ?? ""} ${headers["referer"] ?? ""}`);
    for (const word of VISITORS_WORDS) expect(sent).not.toContain(word);
  }
}

async function openSample(page: Page): Promise<void> {
  await page.goto("/demo");
  await expectAllAdded(page, SAMPLE_PHOTO_COUNT);
}

const counter = (page: Page) => page.locator("#counter");
const ownPhotos = (page: Page) => page.locator("#grid figure[data-mine='1']");
const openTab = (page: Page, name: string) => page.locator("#tabs").getByRole("button", { name, exact: true }).click();

async function closeViewer(page: Page): Promise<void> {
  await page.locator("#close").click();
  await expect(page.locator("#viewer")).toBeHidden();
}

export async function addLookAroundAndDelete(page: Page, move: (page: Page) => Promise<void>): Promise<void> {
  const requests = watchRequests(page);
  await openSample(page);
  await page.locator("#pick").setInputFiles(PHOTO);
  await expectAllAdded(page, SAMPLE_PHOTO_COUNT + 1);
  await expect(counter(page)).toHaveText("016");

  await openTab(page, "Mine");
  await expect(counter(page)).toHaveText("001");
  await expect(ownPhotos(page)).toHaveCount(1);
  await openTab(page, "All photos");
  await expect(counter(page)).toHaveText("016");
  await expect(ownPhotos(page)).toHaveCount(1);

  await ownPhotos(page).locator("button.open").click();
  await expect(page.locator("#position")).toHaveText("1 of 16");
  await expect(page.locator("#who")).toHaveText("You");
  await expect(page.locator("#slide-full")).not.toHaveClass(/loading/);
  await expect(page.locator("#copy-link")).toBeHidden();
  expect(await page.locator("#full").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.locator("#like-full").click();
  await expect(page.locator("#like-full .n")).toHaveText("1");

  if (await page.locator("#comments-btn").isVisible()) await page.locator("#comments-btn").click();
  await page.locator("#comment-input").fill(COMMENT);
  await page.locator("#comment-form").getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments")).toContainText(COMMENT);
  if (await page.locator("#comments-close").isVisible()) await page.locator("#comments-close").click();

  await move(page);
  await expect(page.locator("#position")).toHaveText("2 of 16");
  await expect(page.locator("#who")).toHaveText("Priya");
  await expect(page.locator("#copy-link")).toBeVisible();
  await page.locator("#like-full").click();
  await expect(page.locator("#like-full .n")).toHaveText("13");
  await closeViewer(page);

  await openTab(page, "Highlights");
  await expect(counter(page)).toHaveText("003");
  await openTab(page, "All photos");
  await expect(ownPhotos(page).locator(".n")).toHaveText("1");
  await page.locator("#grid button.open").nth(1).click();
  await expect(page.locator("#like-full .n")).toHaveText("13");
  await closeViewer(page);

  await ownPhotos(page).locator("button.open").click();
  await page.locator("#delete").click();
  await page.locator("#delete-confirm").click();
  await expect(counter(page)).toHaveText("015");
  await expect(ownPhotos(page)).toHaveCount(0);
  await expectNothingSent(requests);
}

export async function reloadAndFindNothing(page: Page): Promise<void> {
  const requests = watchRequests(page);
  await openSample(page);
  await page.locator("#pick").setInputFiles(PHOTO);
  await expectAllAdded(page, SAMPLE_PHOTO_COUNT + 1);
  await page.locator("#grid button.open").nth(1).click();
  await page.locator("#like-full").click();
  await expect(page.locator("#like-full .n")).toHaveText("13");
  await closeViewer(page);

  await page.reload();
  await expectAllAdded(page, SAMPLE_PHOTO_COUNT);
  await expect(counter(page)).toHaveText("015");
  await expect(ownPhotos(page)).toHaveCount(0);
  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#like-full .n")).toHaveText("12");
  await expectNothingSent(requests);
}

export async function changeName(page: Page): Promise<void> {
  const requests = watchRequests(page);
  await openSample(page);
  await page.locator("#pick").setInputFiles(PHOTO);
  await expectAllAdded(page, SAMPLE_PHOTO_COUNT + 1);
  await page.locator("#me").click();
  const sheet = page.locator("#me-sheet");
  await sheet.locator("input[name=name]").fill("   ");
  await sheet.getByRole("button", { name: "Save name" }).click();
  await expect(sheet).toBeVisible();
  await sheet.locator("input[name=name]").fill(NEW_NAME);
  await sheet.getByRole("button", { name: "Save name" }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.locator(`#view input[value="${NEW_NAME}"]`)).toHaveCount(0);
  await expect(ownPhotos(page)).toHaveCount(1);
  await ownPhotos(page).locator("button.open").click();
  await expect(page.locator("#who")).toHaveText(NEW_NAME);
  await expectNothingSent(requests);
  expect(await page.context().cookies()).toEqual([]);
  await page.reload();
  await expect(page.locator("#me")).toHaveAccessibleName(/You/);
}

export async function downloadWithOwnPhotos(page: Page): Promise<void> {
  const requests = watchRequests(page);
  await openSample(page);
  await page.locator("#pick").setInputFiles([PHOTO, SECOND_PHOTO]);
  await expectAllAdded(page, SAMPLE_PHOTO_COUNT + 2);
  await page.locator("#download-all").click();
  const downloading = page.waitForEvent("download");
  await page.locator("#download-start").click();
  const zip = zipFiles(await savedFile(await downloading));
  expect(zip).toHaveLength(SAMPLE_PHOTO_COUNT + 2);
  expect(fingerprints(zip)).toEqual(expect.arrayContaining(fingerprints([PHOTO.buffer, SECOND_PHOTO.buffer])));
  await expectNothingSent(requests);
}

export async function addPhotosAmongBadFiles(page: Page): Promise<void> {
  const requests = watchRequests(page);
  await openSample(page);
  await page.locator("#pick").setInputFiles([
    PHOTO,
    { name: "notes-secret.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") },
    SECOND_PHOTO,
  ]);
  await expect(ownPhotos(page)).toHaveCount(2);
  const refused = page.locator('#grid .uploading[data-state="failed"]');
  await expect(refused).toHaveCount(1);
  await expect(page.locator("#grid .uploading")).toHaveCount(1);
  await refused.getByRole("button").click();
  await expect(page.locator("#unsent-reason")).toHaveText("Didn’t upload. notes-secret.txt isn’t a photo, so it can’t be shared.");
  await page.locator("#unsent-remove").click();
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
  await expect(counter(page)).toHaveText("017");
  await expectNothingSent(requests);
}

export async function selectAndDelete(page: Page): Promise<void> {
  const requests = watchRequests(page);
  await openSample(page);
  await page.locator("#pick").setInputFiles([PHOTO, SECOND_PHOTO]);
  await expectAllAdded(page, SAMPLE_PHOTO_COUNT + 2);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  const photos = page.locator("#grid button.open");
  for (const index of [0, 1, 2]) await photos.nth(index).click();
  await expect(page.locator("#selected-count")).toHaveText("3 selected");
  await expect(page.locator("#selected-delete")).toBeHidden();
  await photos.nth(2).click();
  await page.locator("#selected-delete").click();
  await page.locator("#bulk-delete-confirm").click();
  await expect(ownPhotos(page)).toHaveCount(0);
  await expect(counter(page)).toHaveText("015");
  await expectNothingSent(requests);
}
