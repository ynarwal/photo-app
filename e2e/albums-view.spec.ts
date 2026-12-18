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
