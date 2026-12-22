import { UNCORRECTED_P3_CORNERS } from "./photo-formats";
import { RENDERING_TIMEOUT_MS, showOnOtherBrowsers } from "./photo-rendering";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(RENDERING_TIMEOUT_MS);

test("photos added on an iPhone show correctly in Chrome on Android and in Firefox", async ({ page, playwright }) => {
  const chrome = await playwright.chromium.launch();
  const firefox = await playwright.firefox.launch();
  try {
    const android = await chrome.newPage({ ...devices["Pixel 7"], reducedMotion: "reduce", ignoreHTTPSErrors: true });
    const computer = await firefox.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", ignoreHTTPSErrors: true });
    await showOnOtherBrowsers(page, SAFARI_SERVER, [{ page: android }, { page: computer, colours: UNCORRECTED_P3_CORNERS }]);
  } finally {
    await chrome.close();
    await firefox.close();
  }
});
