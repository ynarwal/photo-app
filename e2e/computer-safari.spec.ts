import { addAndDownloadFormat, addGoodPhotosAmongBadFiles, FORMATS } from "./photo-formats";
import { addReloadAndDownload, JOURNEY_TIMEOUT_MS } from "./photo-journey";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["Desktop Safari"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });

test("photos added in Safari on a Mac survive a reload and download exactly as they were", async ({ page }) => {
  test.setTimeout(JOURNEY_TIMEOUT_MS);
  await addReloadAndDownload(page, SAFARI_SERVER);
});

for (const format of FORMATS) {
  test(`${format.title} added in Safari on a Mac looks right and downloads`, async ({ page }) => {
    await addAndDownloadFormat(page, SAFARI_SERVER, format);
  });
}

test("files that can't be shared in Safari on a Mac say so and don't hold up the good photos", async ({ page }) => {
  await addGoodPhotosAmongBadFiles(page, SAFARI_SERVER);
});
