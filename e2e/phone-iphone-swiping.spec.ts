import { slowPhotoShowsItsOwnThumbnail, turningThePhoneFitsAZoomedPhoto } from "./photo-swiping";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });

test("a photo still loading shows its own thumbnail while swiping on an iPhone", async ({ page }) => {
  await slowPhotoShowsItsOwnThumbnail(page, SAFARI_SERVER);
});

test("turning an iPhone on its side fits a zoomed photo to the screen", async ({ page }) => {
  await turningThePhoneFitsAZoomedPhoto(page, SAFARI_SERVER);
});
