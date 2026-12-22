import { RENDERING_TIMEOUT_MS, showEveryPhoto } from "./photo-rendering";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Desktop Chrome"] });
test.setTimeout(RENDERING_TIMEOUT_MS);

test("every photo format shows correctly in the grid and the viewer in Chrome on a computer", async ({ page }) => {
  await showEveryPhoto(page, HTTP_SERVER);
});
