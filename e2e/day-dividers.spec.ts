import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const NOON = Date.UTC(2027, 5, 14, 12, 0, 0);
const DAY_MS = 24 * 60 * 60 * 1000;

async function eventWithPhotos(browser: import("@playwright/test").Browser, label: string, times: number[]): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'days-${label}-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Days ${label} ${RUN}`);
  await host.getByLabel("Date").fill("2027-06-14");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Days ${label} ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  times.forEach((at, i) => {
    runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('dd${label}${RUN}-${i}', ${eventId}, 'Cleo', 'image/jpeg', ${at})`);
  });
  return new URL(link).pathname;
}

test("a trip across two days shows a divider for each day", async ({ browser, page }) => {
  const path = await eventWithPhotos(browser, "two", [NOON, NOON + 60_000, NOON + 2 * DAY_MS]);
  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(3);
  const dividers = page.locator("#grid .day-divider");
  await expect(dividers).toHaveCount(2);
  await expect(dividers.first()).toHaveText(/^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2,3}$/);
  const texts = await dividers.allTextContents();
  expect(texts[0]).not.toBe(texts[1]);
  await expect(dividers.first()).toHaveAttribute("data-count", "1");
  await expect(dividers.nth(1)).toHaveAttribute("data-count", "2");
  await expect(dividers.first()).toHaveCSS("font-weight", "600");
});

test("the viewer moves from the last photo of one day to the first of the next", async ({ browser, page }) => {
  const path = await eventWithPhotos(browser, "walk", [NOON, NOON + 60_000, NOON + 2 * DAY_MS]);
  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(3);
  const buttons = page.locator("#grid figure button.open");
  const newestDayPhoto = buttons.nth(0);
  const nextDayPhotoId = await buttons.nth(1).getAttribute("data-id");
  const newestDayPhotoId = await newestDayPhoto.getAttribute("data-id");
  await newestDayPhoto.click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#viewer img[src*='" + nextDayPhotoId + "']").first()).toBeAttached();
  expect(nextDayPhotoId).not.toBe(newestDayPhotoId);
});

test("a single-day event shows no dividers", async ({ browser, page }) => {
  const path = await eventWithPhotos(browser, "one", [NOON, NOON + 60_000]);
  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await expect(page.locator("#grid .day-divider")).toHaveCount(0);
});
