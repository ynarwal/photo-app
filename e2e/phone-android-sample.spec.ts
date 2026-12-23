import { addLookAroundAndDelete, addPhotosAmongBadFiles, changeName, downloadWithOwnPhotos, reloadAndFindNothing, SAMPLE_TIMEOUT_MS, selectAndDelete } from "./sample-visit";
import { photoFile } from "./photo-formats";
import { fingerprints, savedFile } from "./photo-journey";
import { catchShares, lastShared } from "./share-sheet";
import { devices, expect, test, type Page } from "./test";

test.use({ ...devices["Pixel 7"] });
test.setTimeout(SAMPLE_TIMEOUT_MS);

async function swipeToNext(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const box = (await page.locator("#stage").boundingBox())!;
  const y = box.y + box.height / 2;
  const startX = box.x + box.width * 0.8;
  const STEPS = 10;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: startX, y }] });
  for (let i = 1; i <= STEPS; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: startX - (box.width * 0.6 * i) / STEPS, y }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test("on a phone, a photo added to the sample can be found, swiped, liked, commented on and deleted, and is never sent", async ({ page }) => {
  await addLookAroundAndDelete(page, swipeToNext);
});

test("nothing done on the sample is there after a reload", async ({ page }) => {
  await reloadAndFindNothing(page);
});

test("a new name on the sample shows on the visitor's photos and stays in the page", async ({ page }) => {
  await changeName(page);
});

test("a zip of the sample holds the visitor's own photos", async ({ page }) => {
  await downloadWithOwnPhotos(page);
});

test("the sample says why a file can't be shared and adds the photos around it", async ({ page }) => {
  await addPhotosAmongBadFiles(page);
});

test("on the sample, Select deletes the visitor's own photos and only those", async ({ page }) => {
  await selectAndDelete(page);
});

test("the sample's report, note and copied photo link do what they say", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.locator("#welcome")).toBeHidden();
  await page.locator("#grid button.open").first().click();
  await page.locator("#report").click();
  await page.locator("#report-confirm").click();
  await expect(page.locator("#toast-message")).toHaveText("Reported. The host will take a look.");

  const id = await page.locator("#grid button.open").nth(4).getAttribute("data-id");
  await page.goto(`/e/demo#photo-${id}`);
  await expect.poll(() => new URL(page.url()).pathname).toBe("/demo");
  await expect(page.locator("#position")).toHaveText("5 of 15");
});

test("a download from the sample says so when it can't start, and works on the next tap", async ({ page }) => {
  await page.goto("/demo");
  await page.route("**/original", (route) => route.abort());
  await page.locator("#download-all").click();
  await page.locator("#download-start").click();
  await expect(page.locator("#toast-message")).toHaveText("Couldn’t start the download. Try again.");

  await page.unroute("**/original");
  await page.reload();
  await page.locator("#download-all").click();
  const downloading = page.waitForEvent("download");
  await page.locator("#download-start").click();
  expect((await downloading).suggestedFilename()).toBe("sample-event.zip");
});

test("the sample shows its photos and sends nothing when its own script can't load", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") sent.push(request.url()); });
  await page.route(/\/assets\/sample\.[0-9a-f]+\.js$/, (route) => route.abort());
  await page.goto("/demo");
  await expect(page.locator("#grid button.open")).toHaveCount(15);
  await page.locator("#pick").setInputFiles({ name: "mine.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg") });
  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(page.locator("#grid figure")).toHaveCount(15);
  expect(sent).toEqual([]);
});

test("a photo added to the sample is saved from the phone's share sheet, or as a file when the sheet won't open", async ({ page }) => {
  const photo = { name: "mine.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg") };
  await catchShares(page, ["NotAllowedError"]);
  await page.goto("/demo");
  await page.locator("#pick").setInputFiles(photo);
  await expect(page.locator("#grid figure[data-mine='1']")).toHaveCount(1);
  await page.locator("#grid button.open").first().click();
  const downloading = page.waitForEvent("download");
  await page.locator("#download").click();
  expect(fingerprints([await savedFile(await downloading)])).toEqual(fingerprints([photo.buffer]));

  await expect(page.locator("#download")).not.toHaveAttribute("aria-busy", "true");
  await page.locator("#download").click();
  await expect.poll(async () => fingerprints(await lastShared(page))).toEqual(fingerprints([photo.buffer]));
});

test("coming back to the sample after leaving starts it afresh", async ({ page }) => {
  await page.goto("/demo");
  await page.locator("#pick").setInputFiles({ name: "mine.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg") });
  await expect(page.locator("#counter")).toHaveText("016");
  const isLoadedAgain = page.waitForEvent("load");
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await isLoadedAgain;
  await expect(page.locator("#counter")).toHaveText("015");
});
