import { randomBytes } from "node:crypto";
import { hostEvent } from "./host-event";
import { expect, test, type Locator } from "./test";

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
