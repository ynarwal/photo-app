import { addBigBatch, addFromSeveralGuests, BATCH_TIMEOUT_MS, loseSignalHalfway, pickMoreWhileUploading } from "./photo-batches";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(BATCH_TIMEOUT_MS);

test("20 camera photos picked at once on an iPhone all arrive", async ({ page }) => {
  await addBigBatch(page, SAFARI_SERVER);
});

test("a batch on an iPhone that loses its signal halfway finishes when the signal returns, with no photo lost or added twice", async ({ page }) => {
  await loseSignalHalfway(page, SAFARI_SERVER);
});

test("three guests adding photos at the same moment on iPhones lose none", async ({ browser, page }) => {
  await addFromSeveralGuests(browser, page, SAFARI_SERVER);
});

test("photos picked on an iPhone while others are still uploading all arrive", async ({ page }) => {
  await pickMoreWhileUploading(page, SAFARI_SERVER);
});
