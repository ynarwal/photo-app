import { hostEvent } from "./host-event";
import { expect, test, type Locator, type Page } from "./test";
import { runSql } from "./worker";

const boxOf = async (part: Locator) => (await part.boundingBox())!;
const focused = (page: Page) => page.locator("*:focus");

test("on a phone the photo with focus stays clear of the bar at the bottom", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Many photos", photos: 30, viewport: { width: 390, height: 700 } });
  await host.goto(path);
  await host.locator("#grid button.open").first().focus();
  for (const [bar, start] of [["#bar", null], ["#selectbar", "#select-toggle"]] as const) {
    if (start) await host.locator(start).click();
    for (let row = 0; row < 5; row++) {
      await host.keyboard.press("ArrowDown");
      const tile = await boxOf(focused(host));
      expect(tile.y + tile.height).toBeLessThanOrEqual((await boxOf(host.locator(bar))).y);
    }
  }
});
