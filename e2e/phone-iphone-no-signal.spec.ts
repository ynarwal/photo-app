import { saveWithNoSignal, SAVING_TIMEOUT_MS } from "./photo-saving";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(SAVING_TIMEOUT_MS);

test("saving a photo with no signal keeps the guest on the event page on an iPhone", async ({ page }) => {
  await saveWithNoSignal(page, SAFARI_SERVER);
});
