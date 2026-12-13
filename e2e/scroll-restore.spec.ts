import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PHOTO_COUNT = 300;

test("going back from settings returns the host to where they were scrolled", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'scroll-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Scroll ${RUN}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Scroll ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${PHOTO_COUNT})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'sc${RUN}-' || i, ${eventId}, 'Cleo', 'image/jpeg', 1000 + i FROM n`,
  );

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
