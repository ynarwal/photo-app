import { addLookAroundAndDelete, changeName, downloadWithOwnPhotos, reloadAndFindNothing, SAMPLE_TIMEOUT_MS } from "./sample-visit";
import { devices, test } from "./test";

test.use({ ...devices["Desktop Chrome"] });
test.setTimeout(SAMPLE_TIMEOUT_MS);

test("on a computer, a photo added to the sample works like a real one and is never sent", async ({ page }) => {
  await addLookAroundAndDelete(page, (page) => page.locator("#next").click());
});

test("on a computer, nothing done on the sample is there after a reload", async ({ page }) => {
  await reloadAndFindNothing(page);
});

test("on a computer, a new name on the sample stays in the page", async ({ page }) => {
  await changeName(page);
});

test("on a computer, a zip of the sample holds the visitor's own photos", async ({ page }) => {
  await downloadWithOwnPhotos(page);
});
