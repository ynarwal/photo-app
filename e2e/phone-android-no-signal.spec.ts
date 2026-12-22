import { saveWithNoSignal, SAVING_TIMEOUT_MS } from "./photo-saving";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });
test.setTimeout(SAVING_TIMEOUT_MS);

test("saving a photo with no signal keeps the guest on the event page on an Android phone", async ({ page }) => {
  await saveWithNoSignal(page, HTTP_SERVER);
});
