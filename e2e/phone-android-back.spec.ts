import { guestGoesBackAfterAdding, guestGoesBackOnWeakSignal, guestGoesBackToTheirPlace, hostGoesBackAfterLinkChanged, hostGoesBackToUnsavedWords } from "./going-back";
import { devices, test } from "./test";

test.use({ ...devices["Pixel 7"] });

test("a host who goes back in Chrome after the link changed sees only the new link", async ({ browser }) => {
  await hostGoesBackAfterLinkChanged(browser);
});

test("a guest who goes back in Chrome sees the photos they added and their count", async ({ browser }) => {
  await guestGoesBackAfterAdding(browser);
});

test("a guest who goes back in Chrome is where they were, and still sees the event with no signal", async ({ browser }) => {
  await guestGoesBackToTheirPlace(browser);
});

test("a guest who goes back in Chrome on a weak signal keeps their place while the new photos load", async ({ browser }) => {
  await guestGoesBackOnWeakSignal(browser);
});

test("a host who goes back in Chrome finds the words they hadn't saved", async ({ browser }) => {
  await hostGoesBackToUnsavedWords(browser);
});
