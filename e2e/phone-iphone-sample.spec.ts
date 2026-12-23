import { addLookAroundAndDelete, changeName, downloadWithOwnPhotos, reloadAndFindNothing, SAMPLE_TIMEOUT_MS } from "./sample-visit";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(SAMPLE_TIMEOUT_MS);

test("on an iPhone, a photo added to the sample works like a real one and is never sent", async ({ page }) => {
  await addLookAroundAndDelete(page, (page) => page.keyboard.press("ArrowRight"));
});

test("on an iPhone, nothing done on the sample is there after a reload", async ({ page }) => {
  await reloadAndFindNothing(page);
});

test("on an iPhone, a new name on the sample stays in the page", async ({ page }) => {
  await changeName(page);
});

test("on an iPhone, a zip of the sample holds the visitor's own photos", async ({ page }) => {
  await downloadWithOwnPhotos(page);
});
