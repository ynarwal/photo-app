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

test("the cover picker names each photo and is one Tab stop, with arrow keys inside", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Pick one", photos: 40 });
  runSql(`UPDATE photos SET guest_name = 'Ana' WHERE id = (SELECT id FROM photos WHERE event_id = ${id} ORDER BY created_at DESC, rowid DESC LIMIT 1 OFFSET 3)`);
  await host.goto(path);
  await host.getByRole("button", { name: "Edit event" }).click();
  await host.getByRole("button", { name: "Add a cover" }).click();
  const sheet = host.locator("#cover-sheet");
  await expect(sheet.locator(".tile")).toHaveCount(30);
  await expect(sheet.locator('.tile[tabindex="0"]')).toHaveCount(1);
  await sheet.locator(".tile").first().focus();
  await host.keyboard.press("ArrowDown");
  await expect(sheet.getByRole("button", { name: "Use photo 4, by Ana" })).toBeFocused();
  const tile = await focused(host).evaluate((el) => ({ offset: getComputedStyle(el).outlineOffset, inner: getComputedStyle(el, "::after").borderTopWidth }));
  expect(tile).toEqual({ offset: "-2px", inner: "2px" });
  await host.keyboard.press("End");
  await expect(sheet.locator(".tile")).toHaveCount(40);
  await expect(sheet.locator('.tile[tabindex="0"]')).toHaveCount(1);
  await expect(sheet.locator(".tile").nth(29)).toBeFocused();
  await host.keyboard.press("ArrowRight");
  await expect(sheet.getByRole("button", { name: "Use photo 31, by Cleo" })).toBeFocused();
  await host.keyboard.press("Enter");
  await expect(host.getByRole("button", { name: "Edit the cover photo" })).toBeVisible();
});

test("an album's tab is in full view while it has focus", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Tabs", photos: 2, viewport: { width: 390, height: 700 } });
  for (const name of ["Ceremony", "Dancing", "Speeches", "Family"]) runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${id}, '${name}', 1)`);
  await host.goto(path);
  const strip = await boxOf(host.locator("#tabs"));
  const tabs = host.locator("#tabs .tab:visible");
  const count = await tabs.count();
  await tabs.first().focus();
  for (const [key, steps] of [["Tab", count - 1], ["Shift+Tab", count - 1]] as const) {
    for (let step = 0; step < steps; step++) {
      await host.keyboard.press(key);
      const tab = await boxOf(focused(host));
      const words = await focused(host).textContent();
      expect(tab.x, `${key} to ${words}`).toBeGreaterThanOrEqual(strip.x);
      expect(tab.x + tab.width, `${key} to ${words}`).toBeLessThanOrEqual(strip.x + strip.width);
    }
  }
});

test("the arrow keys reach every choice of when guests see photos", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Reveal" });
  await host.goto(`/host/events/${id}/settings`);
  await host.locator('[data-sheet="reveal-sheet"]').first().click();
  const sheet = host.locator("#reveal-sheet");
  const timed = sheet.locator('input[name="reveal"][value="at"]');
  await sheet.locator('input[name="reveal"]:checked').focus();
  while (!(await timed.isChecked())) await host.keyboard.press("ArrowDown");
  await expect(timed).toBeFocused();
  await expect(sheet.locator(".reveal-time")).toBeVisible();
  await host.keyboard.press("ArrowDown");
  await expect(timed).not.toBeChecked();
  await expect(host.locator("#toast")).toContainText("Saved");
});
