import { heldSwipeWaitsForTheFinger, quickSwipesEachMoveOnePhoto, slowPhotoShowsItsOwnThumbnail, turningThePhoneFitsAZoomedPhoto } from "./photo-swiping";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Galaxy S8"] });

test("a photo still loading shows its own thumbnail while swiping on a small Android phone", async ({ page }) => {
  await slowPhotoShowsItsOwnThumbnail(page, HTTP_SERVER);
});

test("turning a small Android phone on its side fits a zoomed photo to the screen", async ({ page }) => {
  await turningThePhoneFitsAZoomedPhoto(page, HTTP_SERVER);
});

test("a photo held halfway through a swipe waits for the finger on a small Android phone", async ({ page }) => {
  await heldSwipeWaitsForTheFinger(page, HTTP_SERVER);
});

test("six quick swipes move six photos on a small Android phone", async ({ page }) => {
  await quickSwipesEachMoveOnePhoto(page, HTTP_SERVER);
});
