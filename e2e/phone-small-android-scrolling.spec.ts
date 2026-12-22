import { headerShrinksWithoutMovingPhotos, thumbnailsLoadAhead, tilesAreSquareBeforeTheyAreDrawn } from "./photo-scrolling";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Galaxy S8"], viewport: { width: 320, height: 658 } });

test("thumbnails load well ahead of a scroll on a small Android phone", async ({ page }) => {
  await thumbnailsLoadAhead(page, HTTP_SERVER);
});

test("the photos stay still when the header shrinks on a small Android phone", async ({ page }) => {
  await headerShrinksWithoutMovingPhotos(page, HTTP_SERVER);
});

test("tiles further down are already the right height on a small Android phone", async ({ page }) => {
  await tilesAreSquareBeforeTheyAreDrawn(page, HTTP_SERVER);
});
