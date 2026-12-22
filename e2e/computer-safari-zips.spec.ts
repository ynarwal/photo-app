import { downloadAsHost, downloadSelected, ZIP_TIMEOUT_MS } from "./photo-zips";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["Desktop Safari"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(ZIP_TIMEOUT_MS);

test("a zip of selected photos holds just those photos in Safari on a Mac", async ({ page }) => {
  await downloadSelected(page, SAFARI_SERVER);
});

test("the host's zips hold every photo and the guestbook in Safari on a Mac", async ({ browser, page }) => {
  await downloadAsHost(browser, page, SAFARI_SERVER);
});
