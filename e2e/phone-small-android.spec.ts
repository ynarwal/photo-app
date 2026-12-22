import { addReloadAndDownload, JOURNEY_TIMEOUT_MS, leaveOncePhotosAreAdded } from "./photo-journey";
import { devices, test } from "./test";
import { CHROME_SERVER } from "./worker";

test.use({ ...devices["Galaxy S8"] });
test.setTimeout(JOURNEY_TIMEOUT_MS);

test("photos added on a small Android phone survive a reload and download exactly as they were", async ({ page }) => {
  await addReloadAndDownload(page, CHROME_SERVER);
});

test("once photos show as added, a small Android phone can leave and another guest gets every one in full size", async ({ browser, page }) => {
  await leaveOncePhotosAreAdded(browser, page, CHROME_SERVER);
});
