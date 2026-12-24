import { hostEvent } from "./host-event";
import { expect, test } from "./test";

const FONT_DELAY_MS = 600;

// The service worker answers for the font itself, so the delay below would not reach it.
test.use({ serviceWorkers: "block" });

test("the open page's tab is in full view on a small phone, even when the font arrives late", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Tabs", viewport: { width: 320, height: 640 } });
  await host.route(/\.woff2/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, FONT_DELAY_MS));
    await route.continue();
  });
  for (const page of ["", "/guest-page", "/settings", "/stats"]) {
    await host.goto(`/host/events/${id}${page}`);
    // Measuring before the late font is in use would see the narrower tabs, which fit.
    await host.waitForFunction(() => [...document.fonts].some((font) => font.family.includes("Albert Sans") && font.status === "loaded"));
    const pastTheBar = await host.getByRole("navigation", { name: "Event pages" }).locator("a[aria-current]").evaluate(async (tab) => {
      for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
      const bar = tab.parentElement!.getBoundingClientRect();
      const box = tab.getBoundingClientRect();
      return Math.max(bar.left - box.left, box.right - bar.right);
    });
    expect(pastTheBar, `page "${page}"`).toBeLessThanOrEqual(1);
  }
});
