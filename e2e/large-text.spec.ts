import { randomBytes } from "node:crypto";
import { doneButton, startEditing } from "./edit-event";
import { hostEvent } from "./host-event";
import { expect, test, type Locator, type Page } from "./test";

const RUN = randomBytes(3).toString("hex");
const PHONE = { width: 393, height: 740 };
const LARGEST_TEXT = "html, body { -webkit-text-size-adjust: 200% !important; text-size-adjust: 200% !important; }";

test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

const boxOf = async (part: Locator) => (await part.boundingBox())!;

function linesOf(part: Locator): Promise<number> {
  return part.evaluate((el) => {
    const words = document.createRange();
    const texts = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
    const rects = texts.flatMap((text) => {
      words.selectNodeContents(text);
      return [...words.getClientRects()];
    });
    return new Set(rects.filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
  });
}

test("with the phone's largest text, words stay whole and nothing is cut off", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: `Large text ${RUN}`, photos: 2 });
  await page.goto(path);
  const label = page.locator(".add-label");
  const usual = await boxOf(label);
  await page.addStyleTag({ content: LARGEST_TEXT });
  await expect.poll(async () => (await boxOf(label)).height).toBeGreaterThan(usual.height * 1.5);

  const grown = await boxOf(label);
  expect(grown.y + grown.height).toBeLessThanOrEqual(PHONE.height);

  await page.locator("#add").click();
  await expect(page.locator("#name-sheet")).toBeVisible();
  expect(await linesOf(page.locator("#name-close"))).toBe(1);
  await page.locator("#name-close").click();

  await page.locator("#guestbook-tab").click();
  expect(await linesOf(page.locator("#guestbook-title"))).toBe(1);
  const write = page.locator("#gb-write");
  expect(await write.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await linesOf(write)).toBe(1);
  await page.locator('.tab[data-album=""]').click();

  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  expect((await boxOf(page.locator("#who"))).y).toBeGreaterThanOrEqual(0);

  await page.goto("/");
  await page.addStyleTag({ content: LARGEST_TEXT });
  expect(await linesOf(page.locator("button.menu-open"))).toBe(1);
});

async function openWithLargestText(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.addStyleTag({ content: LARGEST_TEXT });
  await page.evaluate(() => document.fonts.ready);
}

// How far the words of a part reach past the part on either side.
function wordsPastEdge(part: Locator): Promise<number> {
  return part.evaluate((el) => {
    const words = document.createRange();
    words.selectNodeContents(el);
    const [inner, outer] = [words.getBoundingClientRect(), el.getBoundingClientRect()];
    return Math.max(0, outer.left - inner.left, inner.right - outer.right);
  });
}

test("with the largest text, each discount and guest count of an event pack keeps to its own place", async ({ page }) => {
  await openWithLargestText(page, "/organisers");
  const picker = page.locator(".picker");
  await expect(picker.locator(".ladder button")).toHaveCount(4);
  for (const button of await picker.locator(".ladder button").all()) expect(await wordsPastEdge(button)).toBeLessThanOrEqual(0.5);
  const sizes = picker.locator(".choices:visible label");
  await expect(sizes).toHaveCount(3);
  for (const size of await sizes.all()) {
    expect(await linesOf(size)).toBe(1);
    expect(await wordsPastEdge(size)).toBeLessThanOrEqual(0.5);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await linesOf(picker.locator(".quotes .quote:visible b"))).toBe(1);
});

test("with the largest text, every size on Pricing shows all of its words", async ({ page }) => {
  await openWithLargestText(page, "/pricing");
  await expect(page.locator(".size[data-near]")).toHaveCount(1);
  for (const card of await page.locator(".size-card").all()) expect(await wordsPastEdge(card)).toBeLessThanOrEqual(0.5);
  for (const read of await page.locator(".read").all()) expect(await wordsPastEdge(read)).toBeLessThanOrEqual(0.5);
  const room = (await boxOf(page.locator(".answer"))).width;
  for (const read of await page.locator(".read").all()) expect((await boxOf(read)).width).toBeLessThanOrEqual(room);
});

test("with the largest text, both buttons of the landing page's bottom bar are on the screen", async ({ page }) => {
  await openWithLargestText(page, "/");
  await page.locator("section.faq").evaluate((section) => section.scrollIntoView({ block: "start" }));
  const bar = page.locator(".sticky-bar");
  await expect(bar).toBeVisible();
  for (const link of await bar.getByRole("link").all()) {
    const box = await boxOf(link);
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
    expect(await wordsPastEdge(link)).toBe(0);
  }
  const heights = await page.evaluate(() => ({ bar: document.querySelector(".sticky-bar")!.getBoundingClientRect().height, room: parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) }));
  expect(heights.room).toBeGreaterThanOrEqual(heights.bar);
});

test("with the largest text, Done in Edit event stays on one line", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: `Large edit ${RUN}`, viewport: PHONE });
  await host.goto(path);
  await startEditing(host);
  await host.addStyleTag({ content: LARGEST_TEXT });
  await expect.poll(() => linesOf(doneButton(host))).toBe(1);
  expect(await wordsPastEdge(doneButton(host))).toBe(0);
});
