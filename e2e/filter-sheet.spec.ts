import { expect, test } from "@playwright/test";
import { BASE_URL, PNG, RUN, signedInHost } from "./regressions/helpers";

const ALBUMS = ["Ceremony", "Dinner", "Dancing", "Brunch"];

test("the tab row, filter button and shutter fit a 390px phone for a host", async ({ browser }) => {
  const host = await signedInHost(browser, "filter");
  await host.setViewportSize({ width: 390, height: 800 });
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Filter party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link, BASE_URL).pathname;

  await host.goto(path);
  await expect(host.getByRole("button", { name: "Mine" })).toBeHidden();
  for (const name of ALBUMS) {
    host.once("dialog", (d) => d.accept(name));
    await host.getByRole("button", { name: "Filter and sort" }).click();
    await host.getByRole("button", { name: "New album" }).click();
    await expect(host.locator("#tabs .tab", { hasText: name })).toBeVisible();
  }

  await host.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(host.locator("#grid figure")).toHaveCount(1);
  await expect(host.getByRole("button", { name: "Mine" })).toBeVisible();
  await host.goto(path);
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", ...ALBUMS, "Guestbook"]);

  const viewport = host.viewportSize()!;
  const filterBox = (await host.locator("#filter-btn").boundingBox())!;
  expect(filterBox.x + filterBox.width).toBeLessThanOrEqual(viewport.width);

  for (const tab of await host.locator("#tabs .tab").all()) {
    await tab.scrollIntoViewIfNeeded();
    const box = (await tab.boundingBox())!;
    const row = (await host.locator("#tabs").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(row.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(row.x + row.width + 1);
  }

  await host.getByRole("button", { name: ALBUMS[3]! }).click();
  const row = (await host.locator("#tabs").boundingBox())!;
  const selected = (await host.locator("#tabs .tab[aria-pressed=true]").boundingBox())!;
  expect(selected.x + selected.width).toBeLessThanOrEqual(row.x + row.width + 1);

  const shutter = (await host.locator("#add").boundingBox())!;
  expect(Math.abs(shutter.x + shutter.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(2);
  await expect(host.locator("#bar select")).toHaveCount(0);

  const chooser = host.waitForEvent("filechooser", { timeout: 1000 }).catch(() => null);
  await host.getByRole("button", { name: "Add photos" }).click();
  await host.getByLabel("Dinner").check();
  await host.getByRole("button", { name: "Choose photos" }).click();
  expect(await chooser).not.toBeNull();
});
