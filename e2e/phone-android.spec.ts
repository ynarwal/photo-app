import { addReloadAndDownload, JOURNEY_TIMEOUT_MS, leaveOncePhotosAreAdded } from "./photo-journey";
import { devices, test } from "./test";
import { PHONES_URL } from "./worker";

test.use({ ...devices["Pixel 7"], baseURL: PHONES_URL, ignoreHTTPSErrors: true });
test.setTimeout(JOURNEY_TIMEOUT_MS);

test("photos added on an Android phone survive a reload and download exactly as they were", async ({ page }) => {
  await addReloadAndDownload(page);
});

test("once photos show as added, an Android phone can leave and another guest gets every one in full size", async ({ browser, page }) => {
  await leaveOncePhotosAreAdded(browser, page);
});
