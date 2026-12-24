import { approvesDownTheList, firstApprovalOffersTheCover, onlyMovedPhotosWait } from "./photo-review";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });

test("approving several photos in a row keeps the host's place on an Android phone", async ({ page }) => {
  await approvesDownTheList(page, HTTP_SERVER);
});

test("only a photo that has just moved waits before it can be approved on an Android phone", async ({ page }) => {
  await onlyMovedPhotosWait(page, HTTP_SERVER);
});

test("the first approval offers a cover photo that works straight away on an Android phone", async ({ page }) => {
  await firstApprovalOffersTheCover(page, HTTP_SERVER);
});
