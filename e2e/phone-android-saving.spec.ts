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
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });
test.setTimeout(SAVING_TIMEOUT_MS);

test("a photo still saves on an Android phone when the request for it fails", async ({ page }) => {
  await saveWhenTheRequestFails(page, HTTP_SERVER);
});

test("a photo still saves on an Android phone when the server answers with an error", async ({ page }) => {
  await saveWhenTheServerFails(page, HTTP_SERVER);
});

test("a photo cut off halfway is saved whole on an Android phone", async ({ page }) => {
  await saveWhenThePhotoIsCutOff(page, HTTP_SERVER);
});

test("a photo still saves when an Android phone refuses to open the share sheet", async ({ page }) => {
  await saveWhenTheSheetIsRefused(page, HTTP_SERVER);
});

test("closing the share sheet on an Android phone saves nothing, and the next tap works", async ({ page }) => {
  await closeTheSheetThenSave(page, HTTP_SERVER);
});

test("sharing several photos on an Android phone says when one fails, and works on the next try", async ({ page }) => {
  await shareSeveralAfterOneFails(page, HTTP_SERVER);
});
