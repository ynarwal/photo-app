import { loseStoragePartway, sendStraightToStorage, shareFromStorage, shareWithStorageDown, STORAGE_TIMEOUT_MS } from "./photo-storage";
import { devices, test } from "./test";
import { DIRECT_SERVER } from "./worker";

// Chrome refuses a service worker from the test server's self-signed certificate.
test.use({ ...devices["Pixel 7"], baseURL: DIRECT_SERVER.url, ignoreHTTPSErrors: true, serviceWorkers: "block" });
test.setTimeout(STORAGE_TIMEOUT_MS);

test("photos from an Android phone go straight to storage and come back exactly as they were", async ({ page }) => {
  await sendStraightToStorage(page);
});

test("photos from an Android phone still arrive when storage stops answering partway", async ({ page }) => {
  await loseStoragePartway(page);
});

test("a photo shared on an Android phone comes straight from storage in full size", async ({ page }) => {
  await shareFromStorage(page);
});

test("a photo can be shared in full size on an Android phone when storage doesn't answer", async ({ page }) => {
  await shareWithStorageDown(page);
});
