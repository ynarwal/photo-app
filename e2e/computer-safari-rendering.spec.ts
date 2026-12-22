import { RENDERING_TIMEOUT_MS, showEveryPhoto } from "./photo-rendering";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["Desktop Safari"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(RENDERING_TIMEOUT_MS);

test("every photo format shows correctly in the grid and the viewer in Safari on a Mac", async ({ page }) => {
  await showEveryPhoto(page, SAFARI_SERVER);
});
