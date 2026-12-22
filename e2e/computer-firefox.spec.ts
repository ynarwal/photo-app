import { addAndDownloadFormat, addGoodPhotosAmongBadFiles, FORMATS } from "./photo-formats";
import { addReloadAndDownload, JOURNEY_TIMEOUT_MS } from "./photo-journey";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Desktop Firefox"] });

test("photos added in Firefox survive a reload and download exactly as they were", async ({ page }) => {
  test.setTimeout(JOURNEY_TIMEOUT_MS);
  await addReloadAndDownload(page, HTTP_SERVER);
});

for (const format of FORMATS) {
  test(`${format.title} added in Firefox looks right and downloads`, async ({ page }) => {
    await addAndDownloadFormat(page, HTTP_SERVER, format);
  });
}

test("files that can't be shared in Firefox say so and don't hold up the good photos", async ({ page }) => {
  await addGoodPhotosAmongBadFiles(page, HTTP_SERVER);
});
