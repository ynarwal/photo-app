import { approvesDownTheList } from "./photo-review";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });

test("approving several photos in a row keeps the host's place on an iPhone", async ({ page }) => {
  await approvesDownTheList(page, SAFARI_SERVER);
});
