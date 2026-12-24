import { expect, test, type Page } from "./test";
import { BASE_URL, PNG, RUN, signedInHost } from "./regressions/helpers";
import { hostEvent } from "./host-event";
import { distinct } from "./worker";

const ALBUMS = ["Ceremony", "Dinner", "Dancing", "Brunch"];

// How far the chosen tab sticks out past the end of the tab row.
function chosenTabOverflow(page: Page): Promise<number> {
  return page.locator("#tabs").evaluate((row) => {
    const tab = row.querySelector("[aria-pressed=true]")!;
    return tab.getBoundingClientRect().right - row.getBoundingClientRect().right;
  });
}

test("the tab row, filter button and shutter fit a 390px phone for a host", async ({ browser }) => {
  const host = await signedInHost(browser, "filter");
  await host.setViewportSize({ width: 390, height: 800 });
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Filter party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link, BASE_URL).pathname;

  await host.goto(path);
  await expect(host.getByRole("button", { name: "Mine" })).toBeHidden();
  for (const name of ALBUMS) {
    await host.getByRole("button", { name: "Filter and sort" }).click();
    await host.getByRole("button", { name: "New album" }).click();
    await host.getByLabel("Album name").fill(name);
    await host.getByRole("button", { name: "Create album" }).click();
    await expect(host.locator("#tabs .tab", { hasText: name })).toBeVisible();
  }

  await host.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(host.locator("#grid figure")).toHaveCount(1);
  await expect(host.getByRole("button", { name: "Mine" })).toBeVisible();
  await host.goto(path);
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums", ...ALBUMS]);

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

  // The spinner makes the row narrower while an album loads, so measure once it has gone.
  await host.getByRole("button", { name: ALBUMS[3]! }).click();
  await expect(host.locator("#tabs .tab", { hasText: ALBUMS[3]! })).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator("body")).not.toHaveClass(/\bswitching\b/);
  expect(await chosenTabOverflow(host)).toBeLessThanOrEqual(1);

  const shutter = (await host.locator("#add").boundingBox())!;
  expect(Math.abs(shutter.x + shutter.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(2);
  await expect(host.locator("#bar select")).toHaveCount(0);

  const chooser = host.waitForEvent("filechooser", { timeout: 1000 }).catch(() => null);
  await host.getByRole("button", { name: "Add photos" }).click();
  await host.getByLabel("Dinner").check();
  await host.getByRole("button", { name: "Choose photos" }).click();
  expect(await chooser).not.toBeNull();
});

test("the back button closes the filter sheet and stays on the event page", async ({ browser }) => {
  const host = await signedInHost(browser, "sheetback");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Sheet back ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-16");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link, BASE_URL).pathname;

  await host.goto(path);
  await host.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(host.locator("#grid figure")).toHaveCount(1);

  await host.locator("#filter-btn").click();
  await expect(host.locator("#filter-sheet")).toBeVisible();
  await host.goBack();
  await expect(host.locator("#filter-sheet")).toBeHidden();
  expect(new URL(host.url()).pathname).toBe(path);

  await host.locator("#filter-btn").click();
  await expect(host.locator("#filter-sheet")).toBeVisible();
  await host.locator("#filter-close").click();
  await expect(host.locator("#filter-sheet")).toBeHidden();
  expect(new URL(host.url()).pathname).toBe(path);
  await host.waitForFunction(() => !history.state?.sheet);
  await host.goBack();
  await expect.poll(() => new URL(host.url()).pathname).not.toBe(path);
});

test("the filter sheet follows a downward drag, springs back, then closes", async ({ browser }) => {
  const host = await signedInHost(browser, "sheetdrag");
  await host.setViewportSize({ width: 390, height: 710 });
  await host.emulateMedia({ reducedMotion: "reduce" });
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Sheet drag ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-17");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  await host.goto(new URL(link, BASE_URL).pathname);

  await host.locator("#filter-btn").click();
  const sheet = host.locator("#filter-sheet");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + 12;

  await host.mouse.move(x, y);
  await host.mouse.down();
  await host.mouse.move(x, y + 30, { steps: 5 });
  await expect(sheet).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 30)");
  await host.mouse.up();
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveCSS("transform", "none");

  await host.mouse.move(x, y);
  await host.mouse.down();
  await host.mouse.move(x, y + 120, { steps: 5 });
  await host.mouse.up();
  await expect(sheet).toBeHidden();
});

test("the uploader filter shows each guest's photo count", async ({ browser }) => {
  const host = await signedInHost(browser, "sheetcount");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Sheet count ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-18");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link, BASE_URL).pathname;
  await host.goto(path);

  const files = ["a.png", "b.png"].map((name) => ({ name, mimeType: "image/png", buffer: distinct(PNG) }));
  await host.locator("#pick").setInputFiles(files);
  await expect(host.locator("#grid figure")).toHaveCount(2);

  // The uploader list is rendered by the server, so it appears on the next page load.
  await host.goto(path);
  await expect(host.locator("#grid figure")).toHaveCount(2);
  await host.locator("#filter-btn").click();
  const choice = host.locator("#filter-sheet label.choice").filter({ has: host.locator('input[name="by"]:not([value=""])') });
  await expect(choice).toHaveCount(1);
  await expect(choice.locator(".choice-count")).toHaveText("2");
});

test("the chosen album's tab stays in view when the Select button comes back beside it", async ({ browser }) => {
  const host = await signedInHost(browser, "chosen-tab");
  await host.setViewportSize({ width: 390, height: 800 });
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Tab party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  await host.goto(new URL(link, BASE_URL).pathname);
  for (const name of ALBUMS) {
    await host.getByRole("button", { name: "Filter and sort" }).click();
    await host.getByRole("button", { name: "New album" }).click();
    await host.getByLabel("Album name").fill(name);
    await host.getByRole("button", { name: "Create album" }).click();
    await expect(host.locator("#tabs .tab", { hasText: name })).toBeVisible();
  }
  const empty = host.locator("#tabs .tab", { hasText: ALBUMS[2]! });
  const withPhoto = host.locator("#tabs .tab", { hasText: ALBUMS[3]! });
  await withPhoto.click();
  await expect(withPhoto).toHaveAttribute("aria-pressed", "true");
  await host.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(host.locator("#grid figure:not(.uploading)")).toHaveCount(1);

  await empty.click();
  await expect(empty).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator("#select-toggle")).toBeHidden();
  await withPhoto.click();
  await expect(withPhoto).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator("#select-toggle")).toBeVisible();

  expect(await chosenTabOverflow(host)).toBeLessThanOrEqual(1);
});

test("the arrow keys move through the filter sheet's choices, and closing it applies the last one", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: `Filter keys ${RUN}`, photos: 2 });
  await page.goto(path);
  const sheet = page.locator("#filter-sheet");

  await page.locator("#filter-btn").focus();
  await page.keyboard.press("Enter");
  await sheet.getByRole("radio", { name: "Newest" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(sheet).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(sheet.getByRole("radio", { name: "Most liked" })).toBeChecked();
  await expect(sheet).toBeVisible();
  expect(page.url()).not.toContain("sort=");

  await page.keyboard.press("Enter");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/sort=liked/);
  await expect(page.getByRole("button", { name: "Remove sort: Most liked" })).toBeVisible();
});
