import { addAndDownloadFormat, addGoodPhotosAmongBadFiles, FORMATS } from "./photo-formats";
import { addReloadAndDownload, JOURNEY_TIMEOUT_MS } from "./photo-journey";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Desktop Chrome"] });

test("photos added in Chrome on a computer survive a reload and download exactly as they were", async ({ page }) => {
  test.setTimeout(JOURNEY_TIMEOUT_MS);
  await addReloadAndDownload(page, HTTP_SERVER);
});

for (const format of FORMATS) {
  test(`${format.title} added in Chrome on a computer looks right and downloads`, async ({ page }) => {
    await addAndDownloadFormat(page, HTTP_SERVER, format);
  });
}

test("files that can't be shared in Chrome on a computer say so and don't hold up the good photos", async ({ page }) => {
  await addGoodPhotosAmongBadFiles(page, HTTP_SERVER);
});
