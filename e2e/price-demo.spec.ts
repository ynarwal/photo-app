import { expect, test, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

function pricing(page: Page) {
  const section = page.locator("section.pricing");
  return {
    section,
    slider: section.getByRole("slider", { name: "How many guests?" }),
    price: section.locator(".now-price"),
    door: section.locator(".door-says"),
    eleventh: section.locator('[data-guest="11"]'),
    chosen: section.locator(".price-list [aria-current]"),
    news: section.getByRole("status"),
  };
}

async function openSection(page: Page): Promise<void> {
  const isLoaded = page.waitForResponse(/\/assets\/price-demo\.[0-9a-f]+\.js$/);
  await page.goto("/");
  await pricing(page).section.scrollIntoViewIfNeeded();
  await isLoaded;
}

async function tapSliderAt(page: Page, share: number): Promise<void> {
  const { slider } = pricing(page);
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  await slider.tap({ position: { x: box.width * share, y: box.height / 2 } });
}

test("moving the slider to the end shows the biggest price, and back to the start it is free", async ({ page }) => {
  await openSection(page);
  const { price, chosen, door } = pricing(page);
  await expect(price).toHaveText("Free");
  await tapSliderAt(page, 0.99);
  await expect(price).toHaveText("$69.99");
  await expect(chosen).toHaveText("Up to 500 guests$69.99");
  await expect(door).toContainText("guests 11 to 500 still get in");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await tapSliderAt(page, 0.02);
  await expect(price).toHaveText("Free");
  await expect(chosen).toHaveText("Up to 10 guestsFree");
});

test("the keyboard walks the eleventh guest in, with their photo held", async ({ page }) => {
  await openSection(page);
  const { slider, price, door, eleventh, news } = pricing(page);
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "10 guests, free");
  await expect(door).toHaveText("That’s all 10 free guests, and one more is at the door.");
  await expect(eleventh).toHaveCSS("opacity", "0");
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "11 guests, $2.49 once");
  await expect(price).toHaveText("$2.49");
  await expect(eleventh).toHaveCSS("opacity", "1");
  await expect(eleventh).toHaveText("Held");
  await expect(news).toContainText("guest 11 still gets in. Their photos wait for you.");
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the eleventh guest appears without walking in", async ({ page }) => {
    await openSection(page);
    const { eleventh } = pricing(page);
    await expect(eleventh).toHaveCSS("transform", "none");
    await tapSliderAt(page, 0.5);
    await expect(eleventh).toHaveCSS("opacity", "1");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("every price and the held guest show without the slider", async ({ page }) => {
    await page.goto("/");
    const { section, slider, eleventh } = pricing(page);
    await expect(slider).toBeHidden();
    await expect(section.locator(".price-list li")).toHaveText(["Up to 10 guestsFree", "Up to 25 guests$2.49", "Up to 50 guests$7.49", "Up to 100 guests$17.49", "Up to 250 guests$44.99", "Up to 500 guests$69.99"]);
    await expect(eleventh).toHaveCSS("opacity", "1");
    await page.goto("/pricing");
    await expect(page.locator("section.price-includes")).toContainText("Nobody is stopped. New guests still get in");
  });
});
