import { RENDERING_TIMEOUT_MS, showEveryPhoto } from "./photo-rendering";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Desktop Firefox"] });
test.setTimeout(RENDERING_TIMEOUT_MS);

test("every photo format shows correctly in the grid and the viewer in Firefox", async ({ page }) => {
  await showEveryPhoto(page, HTTP_SERVER);
});
