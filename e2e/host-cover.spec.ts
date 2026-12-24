import { hostEvent } from "./host-event";
import { expect, test, type Page } from "./test";
import { runSql } from "./worker";

const LONG_NAME = "Alexandrina and Bartholomew’s golden wedding anniversary garden party weekend";

const addButton = (host: Page) => host.getByRole("button", { name: "Add a cover photo" });
const changeButton = (host: Page) => host.getByRole("button", { name: "Change the cover photo" });

test("a host adds, changes and removes the cover from the round button beside the event's name", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Cover party", photos: 2 });
  await host.goto(`/host/events/${id}`);
  await addButton(host).click();
  const sheet = host.getByRole("dialog", { name: "Cover photo" });
  await expect(sheet.locator(".tile")).toHaveCount(2);
  await expect(sheet.getByRole("button", { name: "No cover" })).toBeHidden();
  await sheet.locator(".tile").first().click();
  await expect(sheet).toBeHidden();
  await expect(changeButton(host)).toBeFocused();
  await expect(changeButton(host).locator("img")).toHaveAttribute("src", /\/thumb$/);
  await expect(addButton(host)).toHaveCount(0);

  await changeButton(host).click();
  await expect(sheet.locator('.tile[aria-current="true"]')).toHaveCount(1);
  await sheet.getByRole("button", { name: "No cover" }).click();
  await expect(addButton(host)).toBeVisible();
  await expect(changeButton(host)).toHaveCount(0);
});

test("a cover that couldn't be saved leaves the old one marked, on the Share page and in Edit event", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Old cover", photos: 2 });
  await host.goto(`/host/events/${id}`);
  await addButton(host).click();
  const sheet = host.getByRole("dialog", { name: "Cover photo" });
  await sheet.locator(".tile").first().click();
  await expect(changeButton(host)).toBeVisible();

  const saves = /\/host\/events\/\d+\/(welcome|cover)/;
  const isOldCoverMarked = async () => {
    await expect(sheet.locator(".tile").first()).toHaveAttribute("aria-current", "true");
    await expect(sheet.locator('.tile[aria-current="true"]')).toHaveCount(1);
  };
  await host.route(saves, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({ status: 500, body: "" });
  });
  await changeButton(host).click();
  await sheet.locator(".tile").nth(1).click();
  await expect(host.locator("#toast")).toContainText("again");
  await changeButton(host).click();
  await isOldCoverMarked();
  await sheet.getByRole("button", { name: "No cover" }).click();
  await changeButton(host).click();
  await isOldCoverMarked();

  await host.goto(path);
  await host.getByRole("button", { name: "Edit event" }).click();
  await host.getByRole("button", { name: "Edit the cover photo" }).click();
  await sheet.locator(".tile").nth(1).click();
  await expect(sheet.getByRole("alert")).toBeVisible();
  await isOldCoverMarked();
});

test("a save still works when the answer comes from the version before the round cover button", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Deploy", photos: 1 });
  await host.goto(`/host/events/${id}`);
  // The save is answered with a redirect, which a route never sees, so the whole save is answered here.
  await host.route(`**/host/events/${id}/welcome`, async (route) => {
    const response = await route.fetch();
    const page = await response.text();
    expect(page).toContain('id="cover-slot"');
    await route.fulfill({ response, body: page.replace('id="cover-slot"', 'class="cover-hero"') });
  });
  await addButton(host).click();
  await host.getByRole("dialog", { name: "Cover photo" }).locator(".tile").first().click();
  await expect(host.locator("#toast")).toContainText("Saved");
  await expect(addButton(host)).toBeVisible();
});

test("the cover button is 40px, takes taps in 44px and never sits on a long name", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Long", photos: 1, viewport: { width: 320, height: 640 } });
  runSql(`UPDATE events SET name = '${LONG_NAME}', cover_photo_id = (SELECT id FROM photos WHERE event_id = ${id}) WHERE id = ${id}`);
  for (const width of [320, 1280]) {
    await host.setViewportSize({ width, height: 640 });
    await host.goto(`/host/events/${id}`);
    const box = (await changeButton(host).boundingBox())!;
    expect([box.width, box.height], `${width}px`).toEqual([40, 40]);
    // A portrait photo, the shape most phones take, must not stretch the circle.
    await changeButton(host).locator("img").evaluate((img: HTMLImageElement) => {
      img.src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"/>')}`;
      return img.decode();
    });
    const photo = (await changeButton(host).locator("img").boundingBox())!;
    expect([photo.width, photo.height], `${width}px`).toEqual([40, 40]);
    const layout = await host.evaluate(({ x, y }) => {
      const button = document.getElementById("cover-change-hero")!;
      const hits = [[x - 22, y], [x + 21, y], [x, y - 22], [x, y + 21]].map(([left, top]) => button.contains(document.elementFromPoint(left!, top!)));
      const words = document.createRange();
      words.selectNodeContents(document.querySelector(".appbar h1")!);
      return { hits, textLeft: words.getBoundingClientRect().left, isTooWide: document.documentElement.scrollWidth > innerWidth };
    }, { x: box.x + 20, y: box.y + 20 });
    expect(layout.hits, `${width}px`).toEqual([true, true, true, true]);
    expect(layout.textLeft, `${width}px`).toBeGreaterThanOrEqual(box.x + box.width + 8);
    expect(layout.isTooWide, `${width}px`).toBe(false);
  }
});
