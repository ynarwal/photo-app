import { addAndDownloadFormat, addGoodPhotosAmongBadFiles, FORMATS } from "./photo-formats";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });

for (const format of FORMATS) {
  test(`${format.title} added on an iPhone looks right and downloads`, async ({ page }) => {
    await addAndDownloadFormat(page, SAFARI_SERVER, format);
  });
}

test("files that can't be shared on an iPhone say so and don't hold up the good photos", async ({ page }) => {
  await addGoodPhotosAmongBadFiles(page, SAFARI_SERVER);
});
