import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PHOTO_COUNT = 300;
const DEEP_PHOTO_COUNT = 500;

async function hostWithPhotos(browser: Browser, name: string, count: number) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'scroll-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(name);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = '${name}'`));
  const eventId = found[0].results[0].id as number;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${name.replace(/ /g, "")}-' || i, ${eventId}, 'Cleo', 'image/jpeg', 1000 + i FROM n`,
  );
  return { page, path };
}

test("going back from settings returns the host to where they were scrolled", async ({ browser }) => {
  const { page, path } = await hostWithPhotos(browser, `Scroll ${RUN}`, PHOTO_COUNT);
  await page.goto(path);
  await expect(async () => {
    await page.locator("#grid-end").scrollIntoViewIfNeeded();
    await expect(page.locator("#grid figure")).toHaveCount(PHOTO_COUNT, { timeout: 1000 });
  }).toPass();
  await page.evaluate(() => scrollTo(0, 3000));
  await expect.poll(() => page.evaluate(() => sessionStorage.length)).toBeGreaterThan(0);

  // A real click would first scroll up to the admin bar; follow the link from where the host is.
  await page.getByRole("link", { name: "Event settings" }).dispatchEvent("click");
  await expect(page).toHaveURL(/\/host\/events\/\d+$/);
  await page.goBack();
  await expect(page.locator("#grid figure").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(2500);
});

test("returning to a position 400 photos down loads it with one page request", async ({ browser }) => {
  const { page, path } = await hostWithPhotos(browser, `Deep ${RUN}`, DEEP_PHOTO_COUNT);
  await page.goto(path);
  await expect(async () => {
    await page.locator("#grid-end").scrollIntoViewIfNeeded();
    await expect(page.locator("#grid figure")).toHaveCount(DEEP_PHOTO_COUNT, { timeout: 1000 });
  }).toPass();
  await page.evaluate((index) => {
    const tile = document.querySelectorAll("#grid figure")[index]!;
    scrollTo(0, tile.getBoundingClientRect().top + scrollY);
  }, 400);
  await expect.poll(() => page.evaluate(() => sessionStorage.length)).toBeGreaterThan(0);
  const savedY = await page.evaluate(() => scrollY);

  await page.getByRole("link", { name: "Event settings" }).dispatchEvent("click");
  await expect(page).toHaveURL(/\/host\/events\/\d+$/);
  const fragments: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("fragment=1")) fragments.push(request.url());
  });
  await page.goBack();
  await expect(page.locator("#grid figure").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(savedY - 200);
  expect(fragments).toHaveLength(1);
  expect(fragments[0]).toContain("limit=");
});
