import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("host makes an album, a guest uploads into it and the tabs filter", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `albums-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Albums party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await host.goto(path);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "New album" }).click();
  await host.getByLabel("Album name").fill("Ceremony");
  await host.getByRole("button", { name: "Create album" }).click();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums", "Ceremony"]);

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await page.getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(0);
  await page.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);

  await page.getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
  await page.getByRole("button", { name: "All photos" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(2);

  await host.getByRole("button", { name: "Ceremony" }).click();
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "Delete album" }).click();
  await host.locator("#album-delete-confirm").click();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums"]);
  await expect(host.locator("#grid figure:visible")).toHaveCount(2);
});

test("opening an album in a 300-photo event asks the server for just that album", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'album-pages-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Album pages ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Album pages ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${eventId}, 'Toasts', 0)`);
  const albums = JSON.parse(runSql(`SELECT id FROM albums WHERE event_id = ${eventId}`));
  const albumId = albums[0].results[0].id as number;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at, album_id)
     SELECT 'ap${RUN}-' || i, ${eventId}, 'Cleo', 'image/jpeg', 1000 + i, CASE WHEN i <= 3 THEN ${albumId} END FROM n`,
  );

  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(120);
  const fragments: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("fragment=1")) fragments.push(request.url());
  });

  await page.getByRole("button", { name: "Toasts" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(3);
  await expect(page.locator("#counter")).toHaveAttribute("aria-label", "3 photos");
  expect(fragments).toHaveLength(1);
  expect(new URL(fragments[0]!).searchParams.get("album")).toBe(String(albumId));

  await page.getByRole("button", { name: "All photos" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(120);
  await expect(page.locator("#counter")).toHaveAttribute("aria-label", "300 photos");
});

test("an album that can't be saved or deleted says so, and tapping twice makes one album", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const shareToken = randomBytes(16).toString("hex");
  const email = `album-errors-${RUN}@example.com`;
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('${email}', 'Album errors', '2027-01-15', '${shareToken}', ${Date.now()})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto(`/e/${shareToken}`);

  const saves = `**/e/${shareToken}/albums`;
  await host.route(saves, (route) => route.abort());
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "New album" }).click();
  await host.getByLabel("Album name").fill("Speeches");
  await host.locator("#album-name-save").click();
  await expect(host.locator("#album-name-error")).toHaveText("Couldn’t save the album. Check your connection and try again.");

  await host.unroute(saves);
  let requests = 0;
  await host.route(saves, async (route) => {
    requests++;
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await host.locator("#album-name-save").dblclick();
  await expect(host.locator("#tabs .tab", { hasText: "Speeches" })).toHaveCount(1);
  expect(requests).toBe(1);

  await host.route(/\/albums\/\d+\/delete$/, (route) => route.abort());
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "Delete album" }).click();
  await host.locator("#album-delete-confirm").click();
  await expect(host.locator("#album-delete-error")).toHaveText("Couldn’t delete the album. Check your connection and try again.");
});
