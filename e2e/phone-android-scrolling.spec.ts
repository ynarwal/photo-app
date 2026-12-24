import { firstPhotosLoadAlone, headerShrinksWithoutMovingPhotos, scrollingStopsThePhotoLoading, thumbnailsLoadAhead } from "./photo-scrolling";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });

test("thumbnails load well ahead of a scroll on an Android phone", async ({ page }) => {
  await thumbnailsLoadAhead(page, HTTP_SERVER);
});

test("the page is drawn and its first photos load before any others on an Android phone", async ({ page }) => {
  await firstPhotosLoadAlone(page, HTTP_SERVER);
});

test("the photos stay still when the header shrinks on an Android phone", async ({ page }) => {
  await headerShrinksWithoutMovingPhotos(page, HTTP_SERVER);
});

test("a finger that turns out to be scrolling stops the photo under it loading", async ({ page }) => {
  await scrollingStopsThePhotoLoading(page, HTTP_SERVER);
});
