import { downloadAsHost, downloadSelected, ZIP_TIMEOUT_MS } from "./photo-zips";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Galaxy S8"] });
test.setTimeout(ZIP_TIMEOUT_MS);

test("a zip of selected photos holds just those photos on a small Android phone", async ({ page }) => {
  await downloadSelected(page, HTTP_SERVER);
});

test("the host's zips hold every photo and the guestbook on a small Android phone", async ({ browser, page }) => {
  await downloadAsHost(browser, page, HTTP_SERVER);
});
