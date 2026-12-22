import { heldSwipeWaitsForTheFinger, quickSwipesEachMoveOnePhoto, slowPhotoShowsItsOwnThumbnail, turningThePhoneFitsAZoomedPhoto } from "./photo-swiping";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });

test("a photo still loading shows its own thumbnail while swiping on an Android phone", async ({ page }) => {
  await slowPhotoShowsItsOwnThumbnail(page, HTTP_SERVER);
});

test("turning an Android phone on its side fits a zoomed photo to the screen", async ({ page }) => {
  await turningThePhoneFitsAZoomedPhoto(page, HTTP_SERVER);
});

test("a photo held halfway through a swipe waits for the finger on an Android phone", async ({ page }) => {
  await heldSwipeWaitsForTheFinger(page, HTTP_SERVER);
});

test("six quick swipes move six photos on an Android phone", async ({ page }) => {
  await quickSwipesEachMoveOnePhoto(page, HTTP_SERVER);
});
