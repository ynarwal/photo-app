import { arrowKeysStayClearOfTheBar, selectingLeavesThePageStill } from "./photo-scrolling";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Desktop Firefox"], viewport: { width: 390, height: 700 } });

test("clicking a photo to select it doesn't move the page in a narrow Firefox window", async ({ page }) => {
  await selectingLeavesThePageStill(page, HTTP_SERVER, (x, y) => page.mouse.click(x, y));
});

test("the arrow keys keep the photo with focus clear of the bar in a narrow Firefox window", async ({ page }) => {
  await arrowKeysStayClearOfTheBar(page, HTTP_SERVER);
});
