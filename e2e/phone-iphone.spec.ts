import { addReloadAndDownload, JOURNEY_TIMEOUT_MS, leaveOncePhotosAreAdded } from "./photo-journey";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(JOURNEY_TIMEOUT_MS);

test("photos added on an iPhone survive a reload and download exactly as they were", async ({ page }) => {
  await addReloadAndDownload(page, SAFARI_SERVER);
});

test("once photos show as added, an iPhone can leave and another guest gets every one in full size", async ({ browser, page }) => {
  await leaveOncePhotosAreAdded(browser, page, SAFARI_SERVER);
});
