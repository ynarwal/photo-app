import { expect, test } from "./test";
import { BASE_URL } from "./worker";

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
  await expect(page.locator(".price-list li")).toHaveText([
    "Up to 10 guestsFree2,000 photos",
    "Up to 25 guests$2.492,500 photos",
    "Up to 50 guests$7.495,000 photos",
    "Up to 100 guests$17.4910,000 photos",
    "Up to 250 guests$44.9925,000 photos",
    "Up to 500 guests$69.9950,000 photos",
  ]);
  const free = page.locator(".price-list li").first();
  const [title, photos, price] = await Promise.all([".title", ".photos", ".price"].map((part) => free.locator(part).boundingBox()));
  expect(photos!.y).toBeGreaterThan(title!.y);
  expect(Math.abs(photos!.x - title!.x)).toBeLessThan(1);
  expect(price!.x).toBeGreaterThan(photos!.x + photos!.width);
  const gift = page.locator("main").getByRole("link", { name: "Give an event" });
  await expect(gift).toHaveAttribute("href", "/gift");
  expect((await gift.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
