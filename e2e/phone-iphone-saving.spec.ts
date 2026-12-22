import {
  closeTheSheetThenSave,
  saveWhenTheRequestFails,
  saveWhenTheServerFails,
  saveWhenTheSheetIsRefused,
  saveWhenThePhotoIsCutOff,
  SAVING_TIMEOUT_MS,
  shareSeveralAfterOneFails,
} from "./photo-saving";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(SAVING_TIMEOUT_MS);

test("a photo still saves on an iPhone when the request for it fails", async ({ page }) => {
  await saveWhenTheRequestFails(page, SAFARI_SERVER);
});

test("a photo still saves on an iPhone when the server answers with an error", async ({ page }) => {
  await saveWhenTheServerFails(page, SAFARI_SERVER);
});

test("a photo cut off halfway is saved whole on an iPhone", async ({ page }) => {
  await saveWhenThePhotoIsCutOff(page, SAFARI_SERVER);
});

test("a photo still saves when an iPhone refuses to open the share sheet", async ({ page }) => {
  await saveWhenTheSheetIsRefused(page, SAFARI_SERVER);
});

test("closing the share sheet on an iPhone saves nothing, and the next tap works", async ({ page }) => {
  await closeTheSheetThenSave(page, SAFARI_SERVER);
});

test("sharing several photos on an iPhone says when one fails, and works on the next try", async ({ page }) => {
  await shareSeveralAfterOneFails(page, SAFARI_SERVER);
});
