import { RENDERING_TIMEOUT_MS, showEveryPhoto } from "./photo-rendering";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });
test.setTimeout(RENDERING_TIMEOUT_MS);

test("every photo format shows correctly in the grid and the viewer on an Android phone", async ({ page }) => {
  await showEveryPhoto(page, HTTP_SERVER);
});
