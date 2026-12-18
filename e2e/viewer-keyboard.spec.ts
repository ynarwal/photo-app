import { createHash, randomBytes } from "node:crypto";
import { type Browser, expect, type Page, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PAST_BAR_HIDE_MS = 4_000;
const PAST_ANNOUNCE_MS = 1_000;
const CLOCK_JUMP_MS = 60_000;
const GUESTS = ["Cleo", "Dan", "Ana"];

type Party = { path: string; host: Page };

async function createParty(browser: Browser, name: string, photoCount: number): Promise<Party> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${name}-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`${name} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  const guest = `CASE i % 3 ${GUESTS.map((g, i) => `WHEN ${i} THEN '${g}'`).join(" ")} END`;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${photoCount})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at)
     SELECT '${name}${RUN}-' || i, (SELECT id FROM events WHERE share_token = '${path.split("/")[2]}'), ${guest}, 'image/jpeg', 1000 + i FROM n`,
  );
  return { path, host };
}

async function openFirstPhoto(page: Page, path: string) {
  await page.goto(path);
  await page.locator("button.open").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#viewer")).toBeVisible();
}

test("a key press brings the viewer's controls back, and they stay while one has focus", async ({ browser, page }) => {
  const { path } = await createParty(browser, "keys", 3);
  await page.clock.install();
  await openFirstPhoto(page, path);
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeHidden();

  await page.keyboard.press("Shift");
  await expect(page.locator("#viewer-bar")).toBeVisible();

  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeHidden();
  const comments = page.locator("#comments-btn");
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(comments).toBeFocused({ timeout: 200 });
  }).toPass();
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(comments).toBeVisible();
});

test("the viewer says who each photo is from and its position, once someone stops on it", async ({ browser, page }) => {
  const { path } = await createParty(browser, "says", 6);
  await page.clock.install();
  const said = page.locator("#viewer").getByRole("status").filter({ hasText: "Photo by" });
  await openFirstPhoto(page, path);
  await page.clock.pauseAt(Date.now() + CLOCK_JUMP_MS);
  await expect(said).toHaveText("Photo by Cleo, 1 of 6");

  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await expect(page.locator("#who")).toHaveText("Ana");
  await expect(said).toHaveText("Photo by Cleo, 1 of 6");
  await page.clock.runFor(PAST_ANNOUNCE_MS);
  await expect(said).toHaveText("Photo by Ana, 5 of 6");
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`closing the viewer returns to the photo last shown, with motion ${reducedMotion}`, async ({ browser, page }) => {
    const { path } = await createParty(browser, `back-${reducedMotion}`, 80);
    await page.emulateMedia({ reducedMotion });
    await openFirstPhoto(page, path);
    for (let i = 0; i < 60; i++) await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(page.locator("#viewer")).toBeHidden();
    const last = page.locator("button.open").nth(60);
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 1 });
  });
}

test("cover, delete and report say when the request never reaches the server, and can be tried again", async ({ browser, page }) => {
  const { path, host } = await createParty(browser, "offline", 2);
  for (const who of [host, page]) await who.route(/\/photos\/[^/]+\/(cover|delete|report)$/, (route) => route.abort());

  await openFirstPhoto(host, path);
  const cover = host.getByRole("button", { name: "Use as cover" });
  await cover.click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t set the cover photo.");
  await expect(cover).toBeEnabled();

  await host.getByRole("button", { name: "Delete photo" }).click();
  await host.locator("#delete-confirm").click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t delete the photo.");
  await expect(host.locator("#delete-confirm")).toBeEnabled();
  await expect(host.locator("#grid figure")).toHaveCount(2);

  await openFirstPhoto(page, path);
  const report = page.getByRole("button", { name: "Report to host" });
  await report.click();
  await expect(page.locator("#toast")).toHaveText("Couldn’t report the photo.");
  await expect(report).toBeEnabled();
});

test("a link to the oldest of 1,200 photos asks for big pages and says the photo is being opened", async ({ browser, page }) => {
  const { path } = await createParty(browser, "link", 1200);
  const pages: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/[?&]fragment=1/, async (route) => {
    pages.push(route.request().url());
    await held;
    await route.continue();
  });
  await page.goto(`${path}#photo-link${RUN}-1`);
  await expect(page.locator("#toast")).toHaveText("Opening the photo…");
  await expect(page.locator("#toast")).toBeVisible();
  await expect(page.locator("#shutter-hint")).toBeHidden();
  release();
  await expect(page.locator("#viewer")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#toast")).toBeHidden();
  await expect(page.locator("#who")).toHaveText("Dan");
  expect(pages.length).toBeLessThanOrEqual(4);
});
