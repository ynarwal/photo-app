import { approvesDownTheList, firstApprovalOffersTheCover, onlyMovedPhotosWait } from "./photo-review";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });

test("approving several photos in a row keeps the host's place on an iPhone", async ({ page }) => {
  await approvesDownTheList(page, SAFARI_SERVER);
});

test("only a photo that has just moved waits before it can be approved on an iPhone", async ({ page }) => {
  await onlyMovedPhotosWait(page, SAFARI_SERVER);
});

test("the first approval offers a cover photo that works straight away on an iPhone", async ({ page }) => {
  await firstApprovalOffersTheCover(page, SAFARI_SERVER);
});
