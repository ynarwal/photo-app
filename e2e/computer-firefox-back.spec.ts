import { guestGoesBackAfterAdding, guestGoesBackOnWeakSignal, guestGoesBackToTheirPlace, guestLeavesAsThePageLoads, hostGoesBackAfterLinkChanged, hostGoesBackToUnsavedWords } from "./going-back";
import { devices, test } from "./test";

test.use({ ...devices["Desktop Firefox"] });

test("a host who goes back in Firefox after the link changed sees only the new link", async ({ browser }) => {
  await hostGoesBackAfterLinkChanged(browser);
});

test("a guest who goes back in Firefox sees the photos they added and their count", async ({ browser }) => {
  await guestGoesBackAfterAdding(browser);
});

test("a guest who goes back in Firefox is where they were, and still sees the event with no signal", async ({ browser }) => {
  await guestGoesBackToTheirPlace(browser);
});

test("a guest who goes back in Firefox on a weak signal keeps their place while the new photos load", async ({ browser }) => {
  await guestGoesBackOnWeakSignal(browser);
});

test("a host who goes back in Firefox finds the words they hadn't saved", async ({ browser }) => {
  await hostGoesBackToUnsavedWords(browser);
});

test("a guest who leaves a page in Firefox just as it loads causes no error", async ({ browser }) => {
  await guestLeavesAsThePageLoads(browser);
});
