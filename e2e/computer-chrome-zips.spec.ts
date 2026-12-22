import { downloadAsHost, downloadSelected, ZIP_TIMEOUT_MS } from "./photo-zips";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Desktop Chrome"] });
test.setTimeout(ZIP_TIMEOUT_MS);

test("a zip of selected photos holds just those photos in Chrome on a computer", async ({ page }) => {
  await downloadSelected(page, HTTP_SERVER);
});

test("the host's zips hold every photo and the guestbook in Chrome on a computer", async ({ browser, page }) => {
  await downloadAsHost(browser, page, HTTP_SERVER);
});
