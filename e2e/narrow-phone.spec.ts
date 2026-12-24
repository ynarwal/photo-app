import { expect, test, type Locator } from "./test";
import { addPhoto, hostEvent } from "./host-event";

const NARROWEST = { width: 320, height: 568 };
const PRODUCTION_HOST = "everyone.camera";

async function linesOf(words: Locator): Promise<number> {
  return words.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size;
  });
}

test("short labels and numbers stay on one line on the narrowest phones", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Narrow", viewport: NARROWEST });
  for (let i = 0; i < 12; i++) addPhoto(id, "Maximiliana Wolfeschlegelsteinhausen-Bergerdorff", 1000 + i);

  await host.goto(`/host/events/${id}`);
  await host.locator("#show-qr").click();
  const linkHost = host.locator(".link-host");
  await linkHost.evaluate((el, name) => { el.textContent = name; }, PRODUCTION_HOST);
  expect(await linesOf(linkHost), "the host part of the event's link").toBe(1);

  await host.goto("/host/packs");
  await expect(host.locator(".ladder b")).toHaveCount(4);
  for (const discount of await host.locator(".ladder b").all()) expect(await linesOf(discount), "a pack discount").toBe(1);

  await host.goto(path);
  await host.locator("#filter-btn").click();
  const count = host.locator("#filter-sheet label.choice", { hasText: "Maximiliana" }).locator(".choice-count");
  await expect(count).toHaveText("12");
  expect(await linesOf(count), "a guest's photo count").toBe(1);
});

test("an event's row leaves its words room beside Copy link on the narrowest phones", async ({ browser }) => {
  const { host } = await hostEvent(browser, { name: "Narrow", photos: 1, viewport: NARROWEST });
  await host.goto("/host");
  const copy = host.getByRole("button", { name: "Copy link for Narrow" });
  await expect(copy.locator("svg")).toBeVisible();
  const words = (await host.locator(".row-wrap .text strong").boundingBox())!;
  const button = (await copy.boundingBox())!;
  expect(words.width).toBeGreaterThanOrEqual(140);
  expect(words.x + words.width).toBeLessThanOrEqual(button.x);
  const tapArea = await copy.evaluate((el) => {
    const { width, height } = getComputedStyle(el, "::after");
    return [parseFloat(width), parseFloat(height)];
  });
  for (const side of tapArea) expect(side).toBeGreaterThanOrEqual(44);
});

test("the kinds of feedback keep apart on the narrowest phones", async ({ page }) => {
  await page.setViewportSize(NARROWEST);
  await page.goto("/feedback");
  await page.evaluate(() => document.fonts.ready);
  const gaps = await page.locator(".kinds").evaluate((track) => {
    const words = [...track.querySelectorAll("label")].map((label) => {
      const range = document.createRange();
      range.selectNodeContents(label.lastChild!);
      return range.getBoundingClientRect();
    });
    const box = track.getBoundingClientRect();
    const edges = [box.left, ...words.flatMap(({ left, right }) => [left, right]), box.right];
    return [0, 2, 4, 6].map((i) => edges[i + 1]! - edges[i]!);
  });
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(10);
});
