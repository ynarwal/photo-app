import { fewPhotosHoldNothingBack, firstPhotosLoadAlone, firstRowLoadsAloneWhenSlow, headerShrinksWithoutMovingPhotos, scrollingStopsThePhotoLoading, selectingLeavesThePageStill, thumbnailsLoadAhead } from "./photo-scrolling";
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

test("the first row of photos loads before any others on a slow connection on an Android phone", async ({ page }) => {
  await firstRowLoadsAloneWhenSlow(page, HTTP_SERVER);
});

test("an event with only a few photos holds nothing back on a slow connection on an Android phone", async ({ page }) => {
  await fewPhotosHoldNothingBack(page, HTTP_SERVER);
});

test("tapping a photo to select it doesn't move the page on an Android phone", async ({ page }) => {
  await selectingLeavesThePageStill(page, HTTP_SERVER, (x, y) => page.touchscreen.tap(x, y));
});
