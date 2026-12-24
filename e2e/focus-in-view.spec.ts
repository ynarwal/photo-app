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

test("the focus ring on a photo is a dark and a light line, so it shows on any picture", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Ring", photos: 2 });
  await host.goto(path);
  for (const colorScheme of ["light", "dark"] as const) {
    await host.emulateMedia({ colorScheme });
    await host.locator("#filter-btn").focus();
    await host.keyboard.press("Tab");
    await host.locator("#grid button.open").first().focus();
    await expect(host.locator("#grid button.open").first()).toBeFocused();
    const ring = await focused(host).evaluate((tile) => {
      const inner = getComputedStyle(tile, "::after");
      const outer = getComputedStyle(tile);
      return { outer: `${outer.outlineWidth} ${outer.outlineColor}`, inner: `${inner.borderTopWidth} ${inner.borderTopColor}`, ink: outer.getPropertyValue("--fg"), ground: outer.getPropertyValue("--bg") };
    });
    const colours = await host.evaluate(({ ink, ground }) => [ink, ground].map((colour) => {
      const swatch = document.body.appendChild(document.createElement("i"));
      swatch.style.color = colour;
      const shown = getComputedStyle(swatch).color;
      swatch.remove();
      return shown;
    }), ring);
    expect(ring.outer).toBe(`2px ${colours[0]}`);
    expect(ring.inner).toBe(`2px ${colours[1]}`);
  }
});
