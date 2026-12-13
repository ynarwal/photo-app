import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { expectInsideContainer } from "./layout";
import { BASE_URL, runSql } from "./worker";

test("expectInsideContainer passes when inputs fit the card", async ({ page }) => {
  await page.setContent(
    `<style>.card{width:200px;padding:8px}</style><div class="card"><form><input style="width:100%;box-sizing:border-box"><input style="width:100%;box-sizing:border-box"><button>Go</button></form></div>`,
  );
  await expectInsideContainer(page);
});

test("expectInsideContainer fails when an input is wider than its card", async ({ page }) => {
  await page.setContent(
    `<style>.card{width:200px;padding:8px}</style><div class="card"><form><input style="width:400px"></form></div>`,
  );
  await expect(expectInsideContainer(page)).rejects.toThrow();
});

test("expectInsideContainer fails when inputs differ in width", async ({ page }) => {
  await page.setContent(`<div class="card"><form><input style="width:100px"><input style="width:120px"></form></div>`);
  await expect(expectInsideContainer(page)).rejects.toThrow();
});

test("300 grid tiles keep their square size and the scroll position while scrolling through", async ({ browser }) => {
  const run = randomBytes(3).toString("hex");
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'tiles-${run}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Tiles ${run}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const eventId = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Tiles ${run}'`))[0].results[0].id as number;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'ti${run}-' || i, ${eventId}, 'Cleo', 'image/jpeg', 1000 + i FROM n`,
  );

  await page.goto(new URL(link).pathname);
  await expect(async () => {
    await page.locator("#grid-end").scrollIntoViewIfNeeded();
    await expect(page.locator("#grid figure")).toHaveCount(300, { timeout: 1000 });
  }).toPass();
  const tileSizes = () =>
    page.locator("#grid figure").evaluateAll((els) => els.map((el) => `${el.getBoundingClientRect().width}x${el.getBoundingClientRect().height}`));
  await page.evaluate(() => scrollTo(0, 3000));
  const scrolled = await page.evaluate(() => scrollY);
  const before = await tileSizes();
  await page.evaluate(() => scrollBy(0, 1));
  await page.evaluate(() => scrollBy(0, -1));
  expect(await tileSizes()).toEqual(before);
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);
  const squares = before.filter((size) => size.split("x")[0] === size.split("x")[1]);
  expect(squares.length).toBe(before.length);
});
