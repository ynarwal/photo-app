import { CHANGES } from "./page-layout-changes";
import { GUEST_SCREENS } from "./page-layout-rules";
import { checkChange, checkScreen, PHONE_SIZES } from "./page-layout-visit";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });

const GUEST_PAGES = GUEST_SCREENS.filter(({ name }) => name.startsWith("the guest page"));

for (const screen of GUEST_PAGES) {
  test(`on an iPhone, ${screen.name} is laid out well`, ({ browser }) => checkScreen(browser, screen, SAFARI_SERVER, [PHONE_SIZES]));
}

for (const change of CHANGES) {
  test(`on an iPhone, ${change.name} is laid out well`, ({ browser }) => checkChange(browser, change, SAFARI_SERVER, [PHONE_SIZES]));
}
