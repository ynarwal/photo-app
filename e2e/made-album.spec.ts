import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

function addEvent(token: string, photos: number): void {
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('made-${token}@example.com', 'Album party', '2027-01-15', '${token}', ${Date.now()}, ${Date.now() + 86_400_000})`,
  );
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${photos}) INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, taken_at, width, height) SELECT lower(hex(randomblob(4))) || '-0000-4000-8000-' || lower(hex(randomblob(6))), e.id, 'Ben', 'g1', 'image/jpeg', i, 1800000000000 + i * 300000, 1200, 900 FROM n, events e WHERE e.share_token = '${token}'`,
  );
}

test.beforeEach(({ context }) => context.addCookies([{ name: "guest_name", value: "Ann", url: BASE_URL }]));

test("the made album opens from the Albums tab, and a photo opened from it closes back into it", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  addEvent(token, 10);
  await page.goto(`/e/${token}`);
  await page.locator("#tabs").getByRole("button", { name: "Albums" }).click();
  await page.locator("#albums").getByRole("link", { name: "The album" }).click();
  await expect(page).toHaveURL(new RegExp(`/e/${token}/album$`));
  await expect(page.getByRole("heading", { name: "Album party", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: "Photo by Ben" }).first().click();
  const viewer = page.locator("#viewer");
  await expect(viewer).toBeVisible();
  await viewer.locator("#close").click();
  await expect(page).toHaveURL(new RegExp(`/e/${token}/album$`));

  await page.getByRole("link", { name: "All photos and albums" }).click();
  await expect(page).toHaveURL(new RegExp(`/e/${token}#albums$`));
  await expect(page.locator("#albums")).toBeVisible();
});

test("an event with too few photos has no made album yet, and its page says how many it needs", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  addEvent(token, 3);
  await page.goto(`/e/${token}`);
  await page.locator("#tabs").getByRole("button", { name: "Albums" }).click();
  await expect(page.locator("#albums").getByRole("button", { name: "Ben 3 photos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "The album" })).toHaveCount(0);
  await page.goto(`/e/${token}/album`);
  await expect(page.getByRole("heading", { name: "Your album starts at 8 photos" })).toBeVisible();
  await expect(page.getByText("There are 3 photos you can see so far.")).toBeVisible();
});

test("the album page says when it opens while a reveal hides everyone's photos", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  addEvent(token, 12);
  runSql(`UPDATE events SET reveal_mode = 'at', reveal_at = ${Date.now() + 2 * 3_600_000} WHERE share_token = '${token}'`);
  await page.goto(`/e/${token}/album`);
  await expect(page.getByRole("heading", { name: "The album opens with everyone’s photos" })).toBeVisible();
  await expect(page.getByText("They appear in 2 hours. Until then you see only your own.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
