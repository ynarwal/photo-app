import { expect, test, type Page } from "./test";

type Size = { card: string; range: string; price: string; room: string; kept: string };

const FREE: Size = { card: "10 guests", range: "Up to 10 guests", price: "Free", room: "Room for 2,000 photos", kept: "30 days" };
const UP_TO_25: Size = { card: "25 guests", range: "Up to 25 guests", price: "$2.49", room: "Room for 2,500 photos", kept: "90 days" };
const UP_TO_50: Size = { card: "50 guests", range: "Up to 50 guests", price: "$7.49", room: "Room for 5,000 photos", kept: "90 days" };
const OVER_50: Size = { card: "Over 50 guests", range: "Over 50 guests", price: "$22.99", room: "The most room for photos", kept: "90 days" };
const SIZES = [FREE, UP_TO_25, UP_TO_50, OVER_50];
const PX_PER_SIZE = 180;

const PHONE = { width: 375, height: 740 };
const COMPUTER = { width: 1280, height: 900 };

function radio(page: Page, { card, price }: Size) {
  return page.getByRole("radio", { name: `${card} ${price}`, exact: true });
}

const facts = ({ range, room, kept }: Size) => `${range} add photos, and just looking is free. ${room}, kept for ${kept}.`;
const photos = (page: Page) => page.locator(".photo-sheet canvas");

async function openPricing(page: Page): Promise<void> {
  await page.goto("/pricing");
  await expect(page.locator(".size[data-near]")).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
}

async function expectChosen(page: Page, size: Size): Promise<void> {
  const once = size.price === "Free" ? "" : " once";
  await expect(radio(page, size)).toBeChecked();
  await expect(page.locator(".size[data-near]")).toHaveText(`${size.card} ${size.price}`);
  await expect(page.locator(".read:visible .size-price")).toHaveText(`${size.price}${once}`);
  await expect(page.locator(".read:visible .size-facts")).toHaveText(facts(size));
  await expect(page.locator(".read:visible")).toHaveCSS("opacity", "1");
}

// How far the row of cards scrolls from one size to the next on a phone.
function cardStep(page: Page): Promise<number> {
  return page.locator(".size-row").evaluate((row, steps) => (row.scrollWidth - row.clientWidth) / steps, SIZES.length - 1);
}

async function pointAtPhotos(page: Page): Promise<{ x: number; y: number }> {
  await photos(page).scrollIntoViewIfNeeded();
  const box = (await photos(page).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Real touches, which Playwright can send only to Chromium.
async function swipe(page: Page, across: number, down: number): Promise<void> {
  const STEPS = 8;
  const { x, y } = await pointAtPhotos(page);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let step = 1; step <= STEPS; step++) {
    await devtools.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (across * step) / STEPS, y: y + (down * step) / STEPS }] });
  }
  await devtools.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

const drawing = (page: Page) => photos(page).evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

test.describe("with movement", () => {
  test.use({ reducedMotion: "no-preference" });

  test.describe("on a phone", () => {
    test.use({ viewport: PHONE, hasTouch: true });

    test("tapping a size glides to its price, facts and photos", async ({ page }) => {
      await openPricing(page);
      await expectChosen(page, FREE);
      const tenPhotos = await drawing(page);
      await radio(page, UP_TO_25).tap();
      await expectChosen(page, UP_TO_25);
      expect(await drawing(page)).not.toBe(tenPhotos);
      await radio(page, UP_TO_50).tap();
      await expectChosen(page, UP_TO_50);
    });

    test("a swipe down that starts on the photos scrolls the page and keeps the size", async ({ page }) => {
      await openPricing(page);
      const before = await page.evaluate(() => scrollY);
      await swipe(page, 0, -250);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 100);
      await expectChosen(page, FREE);
    });

    test("a swipe across the photos changes the size, with the page staying put", async ({ page }) => {
      await openPricing(page);
      const before = await page.evaluate(() => scrollY);
      await swipe(page, -(await cardStep(page)), 0);
      await expectChosen(page, UP_TO_25);
      expect(await page.evaluate(() => scrollY)).toBe(before);
    });
  });

  test.describe("on a computer", () => {
    test.use({ viewport: COMPUTER });

    test("the arrow keys walk through the sizes, and a screen reader hears only the one it stops on", async ({ page }) => {
      await openPricing(page);
      const status = page.locator(".price-sizes").getByRole("status");
      await expect(status).toBeEmpty();
      const heard = await status.evaluateHandle((element) => {
        const messages: string[] = [];
        new MutationObserver(() => messages.push(element.textContent ?? "")).observe(element, { childList: true });
        return messages;
      });
      await radio(page, FREE).focus();
      for (let press = 1; press < SIZES.length; press++) await page.keyboard.press("ArrowRight");
      await expectChosen(page, OVER_50);
      const message = `$22.99 once. ${facts(OVER_50)}`;
      await expect(status).toHaveText(message);
      expect(await heard.jsonValue()).toEqual([message]);
    });

    test("dragging the photos moves through the sizes, and the next arrow press carries on from there", async ({ page }) => {
      await openPricing(page);
      const { x, y } = await pointAtPhotos(page);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - PX_PER_SIZE * 2, y, { steps: 12 });
      await expect(radio(page, UP_TO_50)).toBeChecked();
      await page.mouse.up();
      await expectChosen(page, UP_TO_50);
      await page.keyboard.press("ArrowRight");
      await expectChosen(page, OVER_50);
    });

    test("letting go between two sizes lands on the nearest one", async ({ page }) => {
      await openPricing(page);
      const { x, y } = await pointAtPhotos(page);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - PX_PER_SIZE * 1.35, y, { steps: 12 });
      await page.mouse.up();
      await expectChosen(page, UP_TO_25);
    });

    test("a press that leaves the photos in one quick move and ends outside doesn't hold on to them", async ({ page }) => {
      await openPricing(page);
      const box = (await photos(page).boundingBox())!;
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width - 10, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width + 50, y);
      await page.mouse.up();
      await page.mouse.move(box.x + 10, y, { steps: 10 });
      await expectChosen(page, FREE);
    });

    test("a drag that pauses on a size is heard only once it is let go", async ({ page }) => {
      await page.clock.install();
      await openPricing(page);
      const status = page.locator(".price-sizes").getByRole("status");
      const { x, y } = await pointAtPhotos(page);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - PX_PER_SIZE, y, { steps: 12 });
      await expect(radio(page, UP_TO_25)).toBeChecked();
      await page.clock.runFor(2000);
      await expect(status).toBeEmpty();
      await page.mouse.up();
      await page.clock.runFor(2000);
      await expect(status).toContainText("$2.49 once. Up to 25 guests");
    });

    test("dragging the cards with a mouse in a narrow window lands on a size, and letting go over a card doesn't pick it", async ({ page }) => {
      await page.setViewportSize(PHONE);
      await openPricing(page);
      const second = (await page.locator(".size").nth(1).boundingBox())!;
      const y = second.y + second.height / 2;
      const from = second.x + second.width / 2;
      const step = await cardStep(page);
      await page.mouse.move(from, y);
      await page.mouse.down();
      await page.mouse.move(from - step * 2, y, { steps: 12 });
      await page.mouse.up();
      await expectChosen(page, UP_TO_50);
    });

    test("the chosen size stays chosen, with its card in view, when the window changes shape", async ({ page }) => {
      await page.setViewportSize(PHONE);
      await openPricing(page);
      const card = page.locator(".size", { has: radio(page, UP_TO_50) }).locator(".size-card");
      const cardLeft = () => card.evaluate((element) => Math.round(element.getBoundingClientRect().left));
      await radio(page, UP_TO_50).check();
      await expectChosen(page, UP_TO_50);
      const left = await cardLeft();
      await page.setViewportSize(COMPUTER);
      await expectChosen(page, UP_TO_50);
      await page.setViewportSize(PHONE);
      await expect.poll(cardLeft).toBe(left);
      await expectChosen(page, UP_TO_50);
    });

    test("pressing the photos on the way to a size doesn't leave it stuck between two", async ({ page }) => {
      await openPricing(page);
      const { x, y } = await pointAtPhotos(page);
      await page.mouse.move(x, y);
      await radio(page, OVER_50).evaluate((input: HTMLInputElement) => input.click());
      await page.mouse.down();
      await page.mouse.up();
      await expectChosen(page, OVER_50);
    });
  });
});

for (const viewport of [{ width: 320, height: 640 }, PHONE, { width: 740, height: 360 }]) {
  test(`at ${viewport.width}px the first card starts level with the heading and the last ends level with the button`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openPricing(page);
    const card = (size: Size) => page.locator(".size", { has: radio(page, size) }).locator(".size-card").evaluate((element) => {
      const { left, right } = element.getBoundingClientRect();
      return { left, right };
    });
    const heading = await page.locator("h1").evaluate((element) => element.getBoundingClientRect().left);
    const button = await page.locator(".price-sizes").getByRole("link", { name: "Create an event" }).evaluate((element) => element.getBoundingClientRect().right);
    expect(Math.abs((await card(FREE)).left - heading)).toBeLessThan(1);
    const row = page.locator(".size-row");
    let left = heading;
    for (const [place, size] of SIZES.entries()) {
      if (place === 0) continue;
      const almostThere = place - 0.3;
      await row.evaluate((element, share) => element.scrollTo({ left: (element.scrollWidth - element.clientWidth) * share }), almostThere / (SIZES.length - 1));
      await expectChosen(page, size);
      const settled = await card(size);
      expect(settled.left, size.card).toBeGreaterThan(left);
      expect(settled.right, size.card).toBeLessThan(button + 1);
      left = settled.left;
    }
    expect(Math.abs((await card(OVER_50)).right - button)).toBeLessThan(1);
  });
}

test("at 320px every price fits and the page never scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openPricing(page);
  for (const size of SIZES) {
    await radio(page, size).check();
    await expectChosen(page, size);
    const spare = await page.locator(".read:visible .size-price").evaluate((price) => {
      const words = document.createRange();
      words.selectNodeContents(price);
      return price.getBoundingClientRect().right - words.getBoundingClientRect().right;
    });
    expect(spare, size.price).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("with reduced motion a size changes at once, with nothing in between", async ({ page }) => {
  await page.setViewportSize(COMPUTER);
  await openPricing(page);
  const rightAway = await radio(page, OVER_50).evaluate((input: HTMLInputElement) => {
    input.click();
    const read = document.querySelector<HTMLElement>('.read[data-size="500"]');
    return { visibility: read?.style.visibility, opacity: read?.style.opacity, transform: read?.style.transform };
  });
  expect(rightAway).toEqual({ visibility: "visible", opacity: "1", transform: "translateX(0px)" });
  await expectChosen(page, OVER_50);
  const { x, y } = await pointAtPhotos(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + PX_PER_SIZE * 0.7, y, { steps: 5 });
  await expect(page.locator(".read:visible")).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
  await page.mouse.up();
  await expectChosen(page, UP_TO_50);
});

test("planning ahead says an early event takes only 10 photos until the day before", async ({ page }) => {
  await openPricing(page);
  const note = page.locator(".price-includes .notes p").filter({ hasText: "Planning ahead?" });
  await expect(note).toContainText("Until the day before its date, it takes only 10 photos in all");
  await expect(note).toContainText("change the date to today");
});

test("paid events list photo locations, off unless the host turns it on, before how long they are kept", async ({ page }) => {
  await openPricing(page);
  const paid = page.locator(".price-includes .paid-events li");
  const locations = paid.filter({ hasText: "Photo locations" });
  await expect(locations).toHaveText("Photo locations Save where new photos were taken, to see them on a map. Off unless you turn it on.");
  await expect(paid.nth(-2)).toHaveText(/^Photo locations/);
  await expect(paid.last()).toHaveText(/^Kept for 90 days/);
});

test("the sizes work when the photos can't load", async ({ page }) => {
  await page.route("**/photos/*/thumb", (route) => route.abort());
  await openPricing(page);
  const squares = await photos(page).evaluate((canvas: HTMLCanvasElement) => {
    const drawn = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
    return drawn.some((value) => value > 0);
  });
  expect(squares).toBe(true);
  await radio(page, UP_TO_50).check();
  await expectChosen(page, UP_TO_50);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, viewport: PHONE });

  test("the free price and every size show, and picking one shows its price", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page.locator(".size")).toHaveText(SIZES.map(({ card, price }) => `${card} ${price}`));
    await expect(radio(page, FREE)).toBeChecked();
    await expect(page.locator(".read:visible")).toContainText("Room for 2,000 photos, kept for 30 days.");
    await expect(page.locator(".photo-sheet")).toBeHidden();
    await radio(page, UP_TO_50).check();
    await expect(page.locator(".read:visible")).toContainText("$7.49 once");
    await expect(page.locator(".read:visible")).toHaveCount(1);
  });
});
