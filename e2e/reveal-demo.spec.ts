import { expect, test, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const NINE_PM = 21 * 60;

function reveal(page: Page) {
  const section = page.locator("section.reveal");
  return {
    section,
    clock: section.getByRole("slider", { name: "Drag the clock" }),
    others: section.locator("[data-added-at]"),
    notice: section.locator(".notice"),
    count: section.locator(".counter"),
    news: section.getByRole("status"),
    pile: section.locator(".pile p"),
    faceDown: section.locator(".photo-back.in"),
    night: section.locator(".sky-dark"),
  };
}

async function openSection(page: Page): Promise<void> {
  const isLoaded = page.waitForResponse(/\/assets\/reveal-demo\.[0-9a-f]+\.js$/);
  await page.goto("/");
  await reveal(page).section.scrollIntoViewIfNeeded();
  await isLoaded;
  await expect(reveal(page).notice).toContainText("in 3 hours");
}

async function tapClockAt(page: Page, share: number): Promise<void> {
  const { clock } = reveal(page);
  await clock.scrollIntoViewIfNeeded();
  const box = (await clock.boundingBox())!;
  await clock.tap({ position: { x: box.width * share, y: box.height / 2 } });
}

test("moving the clock past the hour shows everyone's photos, and moving it back hides them", async ({ page }) => {
  await openSection(page);
  const { others, notice, count, news } = reveal(page);
  await expect(count).toHaveText("003");
  await expect(others.first()).toHaveCSS("opacity", "0");
  await tapClockAt(page, 0.8);
  await expect(count).toHaveText("012");
  await expect(others.first()).toHaveCSS("opacity", "1");
  await expect(others.last()).toHaveCSS("opacity", "1");
  await expect(notice).toHaveCSS("opacity", "0");
  await expect(news).toContainText("The guest now sees everyone’s photos, 12 in all.");
  await tapClockAt(page, 0.1);
  await expect(count).toHaveText("003");
  await expect(others.first()).toHaveCSS("opacity", "0");
  await expect(news).toContainText("The guest sees only their own 3 photos again.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the keyboard moves the clock a quarter of an hour at a time, up to the hour", async ({ page }) => {
  await openSection(page);
  const { clock, notice, count } = reveal(page);
  await clock.focus();
  for (let i = 0; i < 11; i++) await page.keyboard.press("ArrowRight");
  await expect(clock).toHaveValue(String(NINE_PM - 15));
  await expect(notice).toContainText("Everyone’s photos appear in 15 minutes.");
  await expect(count).toHaveText("003");
  await page.keyboard.press("ArrowRight");
  await expect(clock).toHaveAttribute("aria-valuetext", /^9:00\sPM, in the evening$/i);
  await expect(count).toHaveText("012");
  await page.keyboard.press("End");
  await expect(clock).toHaveAttribute("aria-valuetext", /^9:00\sAM, the next morning$/i);
});

test("other guests' photos pile up face down until the hour, and the sky follows the clock", async ({ page }) => {
  await openSection(page);
  const { clock, pile, faceDown, night } = reveal(page);
  await expect(pile).toHaveText(/^4 face down until 9:00\sPM$/i);
  await expect(faceDown).toHaveCount(4);
  await expect(night).toHaveAttribute("opacity", "0");
  await clock.focus();
  await page.keyboard.press("Home");
  await expect(pile).toHaveText("Nobody else has added one yet");
  await expect(faceDown).toHaveCount(0);
  for (let i = 0; i < 23; i++) await page.keyboard.press("ArrowRight");
  await expect(faceDown).toHaveCount(9);
  await page.keyboard.press("ArrowRight");
  await expect(pile).toHaveText("Everyone’s photos are out");
  await expect(faceDown).toHaveCount(0);
  await expect(night).toHaveAttribute("opacity", "1");
  await expect(page.locator(".landing-flyer")).toHaveCount(0);
});

test("the clock, its slider and the whole phone fit above the sticky bar on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await openSection(page);
  const { section, clock } = reveal(page);
  await section.locator(".tray").evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
  const bar = page.locator(".sticky-bar");
  await expect(bar).toBeVisible();
  const top = (await bar.boundingBox())!.y;
  const slider = (await clock.boundingBox())!;
  const phone = (await section.locator(".device").boundingBox())!;
  expect(slider.y).toBeGreaterThanOrEqual(0);
  expect(slider.y + slider.height).toBeLessThanOrEqual(phone.y);
  expect(phone.y + phone.height).toBeLessThanOrEqual(top);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the photos appear without moving", async ({ page }) => {
    await openSection(page);
    const { others, count } = reveal(page);
    await expect(others.first()).toHaveCSS("transform", "none");
    await tapClockAt(page, 0.8);
    await expect(count).toHaveText("012");
    await expect(others.first()).toHaveCSS("opacity", "1");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the phone shows the guest's own photos and the section says when the rest appear", async ({ page }) => {
    await page.goto("/");
    const { section, clock, others, notice } = reveal(page);
    await expect(notice).toContainText("Everyone’s photos appear today at 9:00 pm.");
    await expect(others.first()).toHaveCSS("opacity", "0");
    await expect(clock).toBeHidden();
    const explanation = section.locator("noscript p");
    await expect(explanation).toBeVisible();
    await expect(explanation).toContainText("Then everyone’s appear together.");
    await expect(section.locator(".pile p")).toHaveText("4 face down until 9:00 pm");
  });
});
