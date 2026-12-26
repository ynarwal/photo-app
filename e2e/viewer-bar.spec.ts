import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
// Over a zoomed photo on a phone the bar fades after 3 seconds without a touch.
const PAST_BAR_HIDE_MS = 4_000;

async function createEventWithPhotos(browser: import("@playwright/test").Browser) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'bar-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Bar party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  return new URL(link).pathname;
}

async function uploadTwo(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("button.open")).toHaveCount(2);
}

test("the viewer bar stays while the comment input has focus", async ({ browser, page }) => {
  await page.clock.install();
  await uploadTwo(page, await createEventWithPhotos(browser));
  await page.locator("button.open").first().click();
  await page.locator("#comments-btn").click();
  await page.locator("#comment-input").focus();
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
});

test("the viewer bar shows when the photo was added", async ({ browser, page }) => {
  await uploadTwo(page, await createEventWithPhotos(browser));
  await page.locator("button.open").first().click();
  await expect(page.locator("#when")).toHaveText(/^(just now|\d+ min ago)$/);
});

async function openOnDesktop(browser: import("@playwright/test").Browser) {
  const path = await createEventWithPhotos(browser);
  const desktop = await browser.newContext({ viewport: { width: 1200, height: 800 }, hasTouch: false, isMobile: false });
  const page = await desktop.newPage();
  await page.clock.install();
  await uploadTwo(page, path);
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).not.toHaveClass(/flying/);
  return page;
}

test("on desktop the bar and arrows stay when nobody touches anything, and never cover the photo", async ({ browser }) => {
  const page = await openOnDesktop(browser);
  await page.mouse.move(400, 300);
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
  await expect(page.locator("#viewer-bar")).toHaveCSS("opacity", "1");
  await expect(page.locator("#next")).toBeVisible();
  const bar = (await page.locator("#viewer-bar").boundingBox())!;
  const photo = (await page.locator("#slide-full").boundingBox())!;
  expect(photo.y + photo.height).toBeLessThanOrEqual(bar.y + 1);
});

test("on desktop the viewer bar stays while the comment input has focus", async ({ browser }) => {
  const page = await openOnDesktop(browser);
  await expect(page.locator("#comments-panel")).not.toHaveClass(/open/);
  await page.locator("#comment-input").focus();
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
});

test("on desktop the viewer bar stays while the pointer is over it", async ({ browser }) => {
  const page = await openOnDesktop(browser);
  await page.locator("#viewer-bar").hover();
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
});

test("on desktop the next and previous buttons move between photos", async ({ browser }) => {
  const path = await createEventWithPhotos(browser);
  const desktop = await browser.newContext({ viewport: { width: 1200, height: 800 }, hasTouch: false, isMobile: false });
  const page = await desktop.newPage();
  await uploadTwo(page, path);
  await page.locator("button.open").first().click();
  await expect(page.locator("#prev")).toBeHidden();
  await expect(page.locator("#next")).toBeVisible();
  const [first, second] = await page.locator("button.open").evaluateAll((buttons) => buttons.map((b) => (b as HTMLElement).dataset.id!));
  // The viewer swaps the photo's source only once the new one is decoded, so wait for it.
  await expect(page.locator("#full")).toHaveAttribute("src", new RegExp(`/photos/${first}/`));
  await page.locator("#next").click();
  await expect(page.locator("#full")).toHaveAttribute("src", new RegExp(`/photos/${second}/`));
  await expect(page.locator("#next")).toBeHidden();
  await expect(page.locator("#prev")).toBeVisible();
});

test("on a wide desktop the Like and Download buttons are not covered by the comments panel", async ({ browser }) => {
  const path = await createEventWithPhotos(browser);
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });
  const page = await desktop.newPage();
  await uploadTwo(page, path);
  await page.locator("button.open").first().click();
  await expect(page.locator("#download")).toBeVisible();
  const isTopmost = (selector: string) =>
    page.locator(selector).evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    });
  await expect.poll(() => isTopmost("#download")).toBe(true);
  await expect.poll(() => isTopmost("#like-full")).toBe(true);
  await page.locator("#like-full svg").click();
  await expect(page.locator("#like-full .n")).toHaveText("1");
});

test("on a phone the arrows show, move through the photos and hide at each end", async ({ browser }) => {
  const path = await createEventWithPhotos(browser);
  const touch = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const page = await touch.newPage();
  await uploadTwo(page, path);
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer-bar")).toBeVisible();
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  const previous = page.getByRole("button", { name: "Previous photo" });
  const next = page.getByRole("button", { name: "Next photo" });
  await expect(previous).toBeHidden();
  const box = (await next.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await expect(next).toHaveCSS("opacity", "1");
  await next.tap();
  await expect(page.locator("#position")).toHaveText("2 of 2");
  await expect(next).toBeHidden();
  await previous.tap();
  await expect(page.locator("#position")).toHaveText("1 of 2");
});

test("on a phone held sideways the arrows stand beside the photo, not on it", async ({ browser }) => {
  const path = await createEventWithPhotos(browser);
  const touch = await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true });
  const page = await touch.newPage();
  await uploadTwo(page, path);
  const photo = async () => (await page.locator("#stage").boundingBox())!;
  await page.locator("button.open").first().click();
  const next = (await page.locator("#next").boundingBox())!;
  expect(next.x).toBeGreaterThanOrEqual((await photo()).x + (await photo()).width);
  await page.locator("#next").tap();
  const previous = (await page.locator("#prev").boundingBox())!;
  expect(previous.x + previous.width).toBeLessThanOrEqual((await photo()).x);
});
