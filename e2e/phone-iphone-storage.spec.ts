import { loseStoragePartway, sendStraightToStorage, shareFromStorage, shareWithStorageDown, STORAGE_TIMEOUT_MS } from "./photo-storage";
import { devices, test } from "./test";
import { DIRECT_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: DIRECT_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(STORAGE_TIMEOUT_MS);

test("photos from an iPhone go straight to storage and come back exactly as they were", async ({ page }) => {
  await sendStraightToStorage(page);
});

test("photos from an iPhone still arrive when storage stops answering partway", async ({ page }) => {
  await loseStoragePartway(page);
});

test("a photo shared on an iPhone comes straight from storage in full size", async ({ page }) => {
  await shareFromStorage(page);
});

test("a photo can be shared in full size on an iPhone when storage doesn't answer", async ({ page }) => {
  await shareWithStorageDown(page);
});
