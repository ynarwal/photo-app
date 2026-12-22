import { addAndDownloadFormat, addGoodPhotosAmongBadFiles, FORMATS } from "./photo-formats";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });

for (const format of FORMATS) {
  test(`${format.title} added on an Android phone looks right and downloads`, async ({ page }) => {
    await addAndDownloadFormat(page, HTTP_SERVER, format);
  });
}

test("files that can't be shared on an Android phone say so and don't hold up the good photos", async ({ page }) => {
  await addGoodPhotosAmongBadFiles(page, HTTP_SERVER);
});
