import { randomBytes } from "node:crypto";
import { addClip, addPhotoWhileClipWaits, CLIP_TIMEOUT_MS, clipFile, CLIPS, isClipStart, openAsGuest, refuseLongClip, sharedAt } from "./clip-journey";
import { expectRightColours, lookAt } from "./photo-formats";
import { expectAllAdded } from "./photo-journey";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { HTTP_SERVER, runSql } from "./worker";

test.setTimeout(CLIP_TIMEOUT_MS);

const VIDEO = clipFile("silent.mp4", "VID_1.mp4", "video/mp4");
const FIRST_PART = "**/clips/*/original/1";
const ADDED_TIMEOUT_MS = 60_000;

for (const clip of CLIPS) {
  test(`${clip.title} added on an Android phone reaches the event`, async ({ page }) => {
    await addClip(page, HTTP_SERVER, clip);
  });
}

test("a video's still shows its picture, the right way up and in its own colours", async ({ page }) => {
  await openAsGuest(page, HTTP_SERVER);
  await page.locator("#pick").setInputFiles(clipFile("vp9.webm", "screen.webm", "video/webm"));
  await expectAllAdded(page, 1, ADDED_TIMEOUT_MS);
  const address = await sharedAt(page);
  for (const still of ["thumb", "display"]) {
    const look = await lookAt(page, await (await page.request.get(address + still)).body(), "image/jpeg");
    expect(look.shape).toBe("wide");
    expectRightColours(look, `The ${still} still`);
  }
});

test("on a phone whose decoder never gives a picture, the video is still added within seconds", async ({ page }) => {
  const hangingDecoder = `self.VideoDecoder = class {
    static isConfigSupported = async (config) => ({ supported: true, config });
    state = "unconfigured"; decodeQueueSize = 0; ondequeue = null;
    configure() { this.state = "configured"; }
    decode() {}
    flush() { return new Promise(() => {}); }
    reset() {}
    close() { this.state = "closed"; }
    addEventListener() {}
    removeEventListener() {}
  };`;
  let changedWorkers = 0;
  await page.route("**/assets/clip-worker.*.js", async (route) => {
    const response = await route.fetch();
    changedWorkers++;
    await route.fulfill({ response, body: hangingDecoder + (await response.text()) });
  });
  await openAsGuest(page, HTTP_SERVER);
  await page.locator("#pick").setInputFiles([clipFile("vp9.webm", "screen.webm", "video/webm")]);
  await expect(page.locator("#grid button.open img")).toHaveAttribute("src", /\/thumb$/, { timeout: 15_000 });
  expect(changedWorkers).toBeGreaterThan(0);
});

test("a video over 30 seconds is refused before anything is sent, and says to trim it", async ({ page }) => {
  await refuseLongClip(page, HTTP_SERVER);
});

test("photos keep uploading while a video is being got ready", async ({ page }) => {
  await addPhotoWhileClipWaits(page, HTTP_SERVER);
});

test("a part of a video that is lost on the way is sent again without starting over", async ({ page }) => {
  let started = 0;
  let tries = 0;
  page.on("request", (request) => {
    if (isClipStart(request)) started++;
  });
  await page.route(FIRST_PART, (route) => (++tries === 1 ? route.abort() : route.continue()));
  await openAsGuest(page, HTTP_SERVER);
  await page.locator("#pick").setInputFiles(VIDEO);
  await expectAllAdded(page, 1, ADDED_TIMEOUT_MS);
  expect(tries).toBe(2);
  expect(started).toBe(1);
});

test("a video the server keeps losing stops after two tries, and Retry sends it", async ({ page }) => {
  let started = 0;
  page.on("request", (request) => {
    if (isClipStart(request)) started++;
  });
  const finish = (url: URL) => /\/clips\/[^/]+$/.test(url.pathname);
  await page.route(finish, (route) => route.fulfill({ status: 404, body: "Not found" }));
  await openAsGuest(page, HTTP_SERVER);
  await page.locator("#pick").setInputFiles(VIDEO);
  const failed = page.locator('#grid .uploading[data-state="failed"]');
  await expect(failed).toHaveCount(1, { timeout: ADDED_TIMEOUT_MS });
  expect(started).toBe(2);
  await page.unroute(finish);
  await failed.locator("button.local").click();
  await expect(page.locator("#upload-sheet")).toContainText("The video couldn’t be finished.");
  await page.locator("#unsent-retry").click();
  await expectAllAdded(page, 1, ADDED_TIMEOUT_MS);
});

test("a video that hasn't finished sending is still there after a reload, and finishes by itself", async ({ page }) => {
  await page.route(FIRST_PART, (route) => route.abort());
  await openAsGuest(page, HTTP_SERVER);
  const trying = page.waitForRequest(FIRST_PART);
  await page.locator("#pick").setInputFiles(VIDEO);
  await trying;
  await expect(page.locator("#grid .uploading")).toHaveCount(1);
  await page.unroute(FIRST_PART);
  await page.reload();
  await expectAllAdded(page, 1, ADDED_TIMEOUT_MS);
});

test("a page downloads the code for videos only once a video is picked", async ({ page }) => {
  let downloads = 0;
  page.on("request", (request) => {
    if (/\/assets\/clip-worker\./.test(request.url())) downloads++;
  });
  await openAsGuest(page, HTTP_SERVER);
  expect(downloads).toBe(0);
  await page.locator("#pick").setInputFiles(VIDEO);
  await expectAllAdded(page, 1, ADDED_TIMEOUT_MS);
  expect(downloads).toBeGreaterThan(0);
});

test("a free event offers photos only, and turns away a video that is added anyway", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('clips@example.com', 'Free clips', '2027-01-15', '${token}', ${Date.now()}, 'free')`);
  await page.goto(`/e/${token}`);
  await joinAs(page, "Cleo");
  await expect(page.locator("#pick")).toHaveAttribute("accept", "image/*");
  await expect(page.getByRole("button", { name: "Add photos", exact: true })).toBeVisible();
  await page.locator("#pick").setInputFiles(VIDEO);
  const refused = page.locator('#grid .uploading[data-state="failed"]');
  await expect(refused).toHaveCount(1);
  await refused.locator("button.local").click();
  await expect(page.locator("#upload-sheet")).toContainText("Videos can’t be added to this event, only photos.");
});

test("a paid event's gallery button offers photos and videos, and its camera button photos", async ({ page }) => {
  await openAsGuest(page, HTTP_SERVER);
  await expect(page.locator("#pick")).toHaveAttribute("accept", "image/*,video/*");
  const camera = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Take a photo" }).click();
  expect(await (await camera).element().getAttribute("accept")).toBe("image/*");
  const gallery = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos or videos" }).click();
  expect(await (await gallery).element().getAttribute("accept")).toBe("image/*,video/*");
});
