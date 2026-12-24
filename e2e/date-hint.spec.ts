import { createHash, randomBytes } from "node:crypto";
import { type Browser, expect, type Locator, type Page, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const HINT = "Choose a date";

async function newEventPage(browser: Browser, label: string, isPhone: boolean): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'date-${label}-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const viewport = isPhone ? { width: 390, height: 710 } : { width: 1280, height: 800 };
  const context = await browser.newContext({ viewport, hasTouch: isPhone, isMobile: isPhone });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  return page;
}

function hintOver(date: Locator): Promise<string> {
  return date.evaluate((el) => getComputedStyle(el.closest("label")!, "::after").content);
}

test("on a phone an empty date field says what to do, until a date is picked", async ({ browser }) => {
  const page = await newEventPage(browser, "phone", true);
  const date = page.getByLabel("Date");
  expect(await hintOver(date)).toContain(HINT);

  await date.fill("2027-01-15");
  expect(await hintOver(date)).not.toContain(HINT);
});

test("on a computer the date field keeps the browser's own hint", async ({ browser }) => {
  const page = await newEventPage(browser, "computer", false);
  expect(await hintOver(page.getByLabel("Date"))).not.toContain(HINT);
});
