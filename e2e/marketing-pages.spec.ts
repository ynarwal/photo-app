import { expect, test } from "./test";
import { BASE_URL, visitFrom } from "./worker";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

test("a kind's own page opens on that kind, and a tab moves the address to another kind's page", async ({ page }) => {
  await page.goto(`${BASE_URL}/birthdays`);
  await expect(page.getByRole("radio", { name: "Birthday" })).toBeChecked();
  await expect(page.locator(".table-name")).toHaveText("Sam turns 30");
  await expect(page.getByRole("button", { name: "Pause" })).toBeHidden();
  await expect(page.locator('[data-say="lede-print"]')).toHaveText("A QR card by the cake, a welcome sign at the door.");
  await expect(page.locator('[data-say="question-0"]')).toHaveText("Can friends who can’t come add photos?");
  await page.getByRole("radio", { name: "Trip" }).tap();
  await expect(page.locator(".table-name")).toHaveText("Lisbon trip");
  await expect(page).toHaveURL(/\/trips$/);
  await expect(page.locator(".hero .lead")).toHaveText("Make a page for your trip and share one link. Everyone adds their photos at full size, with no app to install.");
  await expect(page.locator('[data-say="lede-print"]')).toHaveText("Most trips share the link. A QR card suits a shared house.");
  await expect(page.locator('[data-say="question-0"]')).toHaveText("Our trip lasts a week. Is that one event?");
  await expect(page.locator('[data-say="answer-0"]')).toHaveText("Yes: one link holds the whole trip, and everyone keeps adding photos day after day.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the pricing page lists every price and offers a gift", async ({ page }) => {
  await page.goto(`${BASE_URL}/pricing`);
  await expect(page.getByRole("heading", { level: 1, name: "Small events are free. Bigger ones pay once." })).toBeVisible();
  const sizes = page.locator(".size");
  await expect(sizes).toHaveText(["10 guests Free", "25 guests $2.49", "50 guests $7.49", "Over 50 guests $22.99"]);
  await expect(page.locator(".read")).toHaveText([
    /^Free ?Up to 10 guests add photos, and just looking is free\. Room for 2,000 photos, kept for 30 days\.$/,
    /^\$2\.49 once ?Up to 25 guests add photos, and just looking is free\. Room for 2,500 photos, kept for 90 days\.$/,
    /^\$7\.49 once ?Up to 50 guests add photos, and just looking is free\. Room for 5,000 photos, kept for 90 days\.$/,
    /^\$22\.99 once ?Over 50 guests add photos, and just looking is free\. The most room for photos, kept for 90 days\.$/,
  ]);
  const free = sizes.first();
  const [guests, cost] = await Promise.all([".who", ".cost"].map((part) => free.locator(part).boundingBox()));
  expect(cost!.y).toBeGreaterThan(guests!.y);
  expect(Math.abs(cost!.x - guests!.x)).toBeLessThan(1);
  expect((await free.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const gift = page.locator("main").getByRole("link", { name: "Give an event" });
  await expect(gift).toHaveAttribute("href", "/gift");
  expect((await gift.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

const LOCAL_PRICES = [
  { country: "US", sizes: ["Free", "$2.49", "$7.49", "$22.99"], pack: "$65.50 once. That’s $13.10 an event, and you save $49.45." },
  { country: "AU", sizes: ["Free", "A$3.99", "A$11.49", "A$34.99"], pack: "A$99.70 once. That’s A$19.94 an event, and you save A$75.25." },
];

for (const { country, sizes, pack } of LOCAL_PRICES) {
  test(`a visitor in ${country} sees that country's prices on the landing page and on a pack`, async ({ page }) => {
    await page.setExtraHTTPHeaders(visitFrom(country));
    await page.goto(BASE_URL);
    await expect(page.locator("section.pricing .price-list .price")).toHaveText(sizes);
    await expect(page.locator("section.several")).toContainText("save 30% to 50%");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator("section.several").getByRole("link", { name: "For organisers" }).click();
    await expect(page.locator(".quotes .quote:visible")).toHaveText(pack);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
