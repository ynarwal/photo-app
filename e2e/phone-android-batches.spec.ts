import { addBigBatch, addFromSeveralGuests, BATCH_TIMEOUT_MS, loseSignalHalfway, pickMoreWhileUploading } from "./photo-batches";
import { devices, test } from "./test";
import { CHROME_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });
test.setTimeout(BATCH_TIMEOUT_MS);

test("20 camera photos picked at once on an Android phone all arrive", async ({ page }) => {
  await addBigBatch(page, CHROME_SERVER);
});

test("a batch on an Android phone that loses its signal halfway finishes when the signal returns, with no photo lost or added twice", async ({ page }) => {
  await loseSignalHalfway(page, CHROME_SERVER);
});

test("three guests adding photos at the same moment on Android phones lose none", async ({ browser, page }) => {
  await addFromSeveralGuests(browser, page, CHROME_SERVER);
});

test("photos picked on an Android phone while others are still uploading all arrive", async ({ page }) => {
  await pickMoreWhileUploading(page, CHROME_SERVER);
});
