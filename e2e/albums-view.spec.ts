import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function addPhotos(page: Page, count: number): Promise<void> {
  const before = await page.locator("#grid figure").count();
  await page.locator("#pick").setInputFiles(Array.from({ length: count }, (_, i) => ({ name: `${i}.png`, mimeType: "image/png", buffer: distinct(PNG) })));
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(before + count);
}

test("the Albums tab shows every album and person, and a card opens just its photos", async ({ browser, page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, reveal_mode) VALUES ('shelf-${token}@example.com', 'Shelf party', '2027-01-15', '${token}', ${Date.now()}, ${Date.now() + 86_400_000}, 'now')`,
  );
  runSql(`INSERT INTO albums (event_id, name, created_at) SELECT id, 'Ceremony', 0 FROM events WHERE share_token = '${token}'`);
  const ben = await (await browser.newContext()).newPage();
  await ben.goto(`${BASE_URL}/e/${token}`);
  await joinAs(ben, "Ben");
  await addPhotos(ben, 2);

  await page.goto(`/e/${token}`);
  await joinAs(page, "Ann");
  await page.locator("#tabs").getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(0);
  await addPhotos(page, 1);

  const albums = page.locator("#albums");
  const photos = page.locator("#grid figure:visible");
  const albumsTab = page.locator("#tabs").getByRole("button", { name: "Albums" });
  await albumsTab.click();
  await expect(albums.getByRole("button", { name: "Ceremony 1 photo" })).toBeVisible();
  await expect(albums.getByRole("button", { name: "Ben 2 photos" })).toBeVisible();
  await expect(photos).toHaveCount(0);

  await albums.getByRole("button", { name: "Ben 2 photos" }).click();
  await expect(photos).toHaveCount(2);
  await expect(albums).toBeHidden();

  await page.goBack();
  await expect(albumsTab).toHaveAttribute("aria-pressed", "true");
  await albums.getByRole("button", { name: "Ceremony 1 photo" }).click();
  await expect(photos).toHaveCount(1);
  await expect(page.locator("#tabs").getByRole("button", { name: "Ceremony" })).toHaveAttribute("aria-pressed", "true");

  await page.goBack();
  await expect(albums).toBeVisible();
  await page.reload();
  await expect(albums.getByRole("button", { name: "Ceremony 1 photo" })).toBeVisible();
  await expect(page.locator('#tabs .tab[aria-pressed="true"]')).toHaveText(["Albums"]);
  await page.locator("#tabs").getByRole("button", { name: "All photos" }).click();
  await expect(albums).toBeHidden();
  await expect(photos).toHaveCount(3);
});

test("the address keeps #albums while the albums view brings back the whole event, so a reload then reopens it", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, reveal_mode) VALUES ('hash-${token}@example.com', 'Hash party', '2027-01-15', '${token}', ${Date.now()}, ${Date.now() + 86_400_000}, 'now')`,
  );
  runSql(`INSERT INTO albums (event_id, name, created_at) SELECT id, 'Ceremony', 0 FROM events WHERE share_token = '${token}'`);
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2) INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, width, height, album_id) SELECT lower(hex(randomblob(4))) || '-0000-4000-8000-' || lower(hex(randomblob(6))), e.id, 'Ben', 'g1', 'image/jpeg', i, 1200, 900, CASE WHEN i = 1 THEN (SELECT id FROM albums WHERE event_id = e.id) END FROM n, events e WHERE e.share_token = '${token}'`,
  );
  // Each address change reaches the browser on its own, so a reload can land between any two of them.
  await page.addInitScript(() => {
    const hashes: string[] = [];
    (window as unknown as { hashes: string[] }).hashes = hashes;
    for (const name of ["pushState", "replaceState"] as const) {
      const change = history[name].bind(history);
      history[name] = (...args: Parameters<History["pushState"]>) => {
        change(...args);
        hashes.push(location.hash);
      };
    }
  });
  await page.goto(`/e/${token}`);
  await page.locator("#tabs").getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await page.evaluate(() => (window as unknown as { hashes: string[] }).hashes.splice(0));

  await page.locator("#tabs").getByRole("button", { name: "Albums" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await expect(page).toHaveURL(/#albums$/);
  const hashes = await page.evaluate(() => (window as unknown as { hashes: string[] }).hashes);
  expect(hashes.length).toBeGreaterThan(1);
  expect(hashes.filter((hash) => hash !== "#albums")).toEqual([]);
});

test("the app makes an album from the event's photos, and a photo in it opens full screen", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, reveal_mode) VALUES ('book-${token}@example.com', 'Book party', '2027-01-15', '${token}', ${Date.now()}, ${Date.now() + 86_400_000}, 'now')`,
  );
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 12) INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, taken_at, width, height) SELECT lower(hex(randomblob(4))) || '-0000-4000-8000-' || lower(hex(randomblob(6))), (SELECT id FROM events WHERE share_token = '${token}'), 'Guest ' || (i % 3), 'g' || (i % 3), 'image/jpeg', i, ${Date.UTC(2027, 0, 15, 14)} + i * 60000 + (i > 6) * 7200000, 1200, 900 FROM n`,
  );
  await page.goto(`/e/${token}`);
  await joinAs(page, "Ann");
  await page.locator("#tabs").getByRole("button", { name: "Albums" }).click();
  await page.getByRole("link", { name: /The album/ }).click();

  await expect(page.getByRole("heading", { name: "Book party" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How it began" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "The last of it" })).toBeVisible();

  const firstPhoto = page.getByRole("link", { name: /^Photo by/ }).first();
  await firstPhoto.click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "How it began" })).toBeVisible();
  await firstPhoto.click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "How it began" })).toBeVisible();
});
