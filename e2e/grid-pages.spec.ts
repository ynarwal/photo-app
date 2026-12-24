import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PHOTO_COUNT = 300;
const FIRST_PAGE = 120;

test("an event with 300 photos loads the grid in pages as the guest scrolls", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'pages-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Pages ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Pages ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${PHOTO_COUNT})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'pg${RUN}-' || i, ${eventId}, 'Cleo', 'image/jpeg', 1000 + i FROM n`,
  );

  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(FIRST_PAGE);
  await expect(page.locator("#counter")).toHaveAttribute("aria-label", `${PHOTO_COUNT} photos`);

  await expect(async () => {
    const distance = await page.evaluate(() => {
      const end = document.getElementById("grid-end")!.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, end - window.innerHeight * 2.5);
      return { distance: end - window.scrollY - window.innerHeight, screen: window.innerHeight };
    });
    expect(distance.distance).toBeGreaterThan(distance.screen);
    await expect(page.locator("#grid figure")).toHaveCount(PHOTO_COUNT, { timeout: 1000 });
  }).toPass();
  await page.evaluate(() => window.scrollTo(0, 0));

  await expect(async () => {
    await page.locator("#grid-end").scrollIntoViewIfNeeded();
    await expect(page.locator("#grid figure")).toHaveCount(PHOTO_COUNT, { timeout: 1000 });
  }).toPass();
  await expect(page.locator("#counter")).toHaveAttribute("aria-label", `${PHOTO_COUNT} photos`);
  const ids = await page.locator("#grid button.open").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));
  expect(new Set(ids).size).toBe(PHOTO_COUNT);
});

test("a grid page that fails to load is retried", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'retry-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Retry ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Retry ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${PHOTO_COUNT})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'rt${RUN}-' || i, ${eventId}, 'Cleo', 'image/jpeg', 1000 + i FROM n`,
  );

  let failed = false;
  await page.route(/fragment=1/, (route) => {
    if (failed) return route.continue();
    failed = true;
    return route.abort();
  });
  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(FIRST_PAGE);
  await expect(async () => {
    await page.locator("#grid-end").scrollIntoViewIfNeeded();
    await expect(page.locator("#grid figure")).toHaveCount(PHOTO_COUNT, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  expect(failed).toBe(true);
});
