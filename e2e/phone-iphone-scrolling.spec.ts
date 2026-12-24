import { firstPhotosLoadAlone, headerShrinksWithoutMovingPhotos, thumbnailsLoadAhead } from "./photo-scrolling";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });

test("thumbnails load well ahead of a scroll on an iPhone", async ({ page }) => {
  await thumbnailsLoadAhead(page, SAFARI_SERVER);
});

test("the page is drawn and its first photos load before any others on an iPhone", async ({ page }) => {
  await firstPhotosLoadAlone(page, SAFARI_SERVER);
});

test("the photos stay still when the header shrinks on an iPhone", async ({ page }) => {
  await headerShrinksWithoutMovingPhotos(page, SAFARI_SERVER);
});
