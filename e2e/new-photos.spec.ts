import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const CHECK_MS = 15_000;
const HIDDEN_CHECK_MS = 30_000;

async function createEvent(browser: import("@playwright/test").Browser, name: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'np-${name}-${RUN}@example.com', ${Date.now() + 3600000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`${name} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  return new URL(link).pathname;
}

test("new photos from others wait behind a button, and hidden pages don't check", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const path = await createEvent(browser, "NewPhotosA");
  const otherPath = await createEvent(browser, "NewPhotosB");

  await page.clock.install();
  await page.goto(path);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(1);

  const other = await browser.newPage();
  await other.goto(otherPath);
  await joinAs(other, "Bruno");
  await other.locator("#pick").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(other.locator("button.open")).toHaveCount(1);

  const guest = await browser.newPage();
  await guest.goto(path);
  await joinAs(guest, "Cleo");

  const checks: string[] = [];
  page.on("request", (r) => r.url().includes("/slideshow/photos") && checks.push(r.url()));
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await guest.locator("#pick").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("button.open")).toHaveCount(1);
  await page.clock.fastForward(18000);
  expect(checks).toHaveLength(0);
  await expect(page.locator("#new-photos")).toBeHidden();

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const button = page.locator("#new-photos");
  await expect(button).toBeVisible({ timeout: 20000 });
  await expect(button).toHaveText("1 new photo");
  await expect(page.locator("button.open")).toHaveCount(1);
  await button.click();
  await expect(page.locator("button.open")).toHaveCount(2);
  await expect(button).toBeHidden();
});

test("the new photos count only includes photos the open tab shows", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'tabs-${RUN}@example.com', ${Date.now() + 3600000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Tabs ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const hostPath = new URL(await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;
  await host.goto(hostPath);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "New album" }).click();
  await host.getByLabel("Album name").fill("Ceremony");
  await host.getByRole("button", { name: "Create album" }).click();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums", "Ceremony"]);

  await page.clock.install();
  await page.goto(hostPath);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.getByRole("button", { name: "Ceremony" }).click();

  const guest = await browser.newPage();
  await guest.goto(hostPath);
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("#grid figure")).toHaveCount(2);

  const button = page.locator("#new-photos");
  const checked = page.waitForResponse((r) => r.url().includes("/slideshow/photos"));
  await page.clock.fastForward(18000);
  await checked;
  await expect(button).toBeHidden();

  await page.getByRole("button", { name: "All photos" }).click();
  await expect(button).toHaveText("1 new photo");
  await page.getByRole("button", { name: "Ceremony" }).click();
  await expect(button).toBeHidden();

  await guest.getByRole("button", { name: "Ceremony" }).click();
  await guest.locator("#pick").setInputFiles({ name: "d.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("#grid button.open")).toHaveCount(1);
  await page.clock.fastForward(CHECK_MS);
  await expect(button).toHaveText("1 new photo", { timeout: 20000 });
  await button.click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
  await expect(page.locator("#grid figure[data-album]:visible:not([data-album=''])")).toHaveCount(1);
});

test("under Most liked, new photos go to the end of the grid", async ({ browser, page }) => {
  const path = await createEvent(browser, "NewPhotosLiked");

  await page.clock.install();
  await page.goto(path);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(1);
  const firstId = await page.locator("button.open").first().getAttribute("data-id");
  await page.goto(`${path}?sort=liked`);
  await expect(page.locator("button.open")).toHaveCount(1);

  const guest = await browser.newPage();
  await guest.goto(path);
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("button.open")).toHaveCount(2);

  const button = page.locator("#new-photos");
  await page.clock.fastForward(CHECK_MS);
  await expect(button).toHaveText("1 new photo", { timeout: 20000 });
  await button.click();
  await expect(page.locator("button.open")).toHaveCount(2);
  await expect(page.locator("button.open").first()).toHaveAttribute("data-id", firstId!);
});

test("the first new-photo check starts after the newest photo on screen", async ({ browser, page }) => {
  const path = await createEvent(browser, "NewPhotosAfter");
  await page.clock.install();
  await page.goto(path);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(1);
  const newestId = await page.locator("button.open").first().getAttribute("data-id");

  const request = page.waitForRequest((r) => r.url().includes("/slideshow/photos"), { timeout: 20000 });
  await page.goto(path);
  await page.clock.fastForward(CHECK_MS);
  expect(new URL((await request).url()).searchParams.get("after")).toBe(newestId);
});

test("a photo uploaded after an empty first check still reaches the new photos button", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const path = await createEvent(browser, "NewPhotosEmptyFirst");
  await page.clock.install();
  await page.goto(path);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(1);

  const firstCheck = page.waitForResponse((r) => r.url().includes("/slideshow/photos"), { timeout: 20000 });
  await page.goto(path);
  await page.clock.fastForward(CHECK_MS);
  await firstCheck;

  const guest = await browser.newPage();
  await guest.goto(path);
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("button.open")).toHaveCount(2);

  await page.clock.fastForward(CHECK_MS);
  await expect(page.locator("#new-photos")).toHaveText("1 new photo", { timeout: 20000 });
});

for (const { when, checksFirst } of [
  { when: "before the first check", checksFirst: 0 },
  { when: "after a check that found nothing", checksFirst: 1 },
]) {
  test(`another guest's photo still shows as new when it arrives just before your own, ${when}`, async ({ browser, page }) => {
    test.setTimeout(90_000);
    const path = await createEvent(browser, `NewPhotosOwn${checksFirst}`);
    const other = await browser.newPage();
    await other.goto(path);
    await joinAs(other, "Cleo");
    await other.locator("#pick").setInputFiles({ name: "first.png", mimeType: "image/png", buffer: distinct(PNG) });
    await expect(other.locator("#grid button.open")).toHaveCount(1);

    await page.clock.install();
    await page.goto(path);
    await joinAs(page, "Alma");
    await expect(page.locator("#grid button.open")).toHaveCount(1);
    for (let check = 0; check < checksFirst; check++) {
      const answered = page.waitForResponse((r) => r.url().includes("/slideshow/photos"), { timeout: 20_000 });
      await page.clock.fastForward(CHECK_MS);
      await answered;
    }

    await other.locator("#pick").setInputFiles({ name: "second.png", mimeType: "image/png", buffer: distinct(PNG) });
    await expect(other.locator("#grid button.open")).toHaveCount(2);
    await page.locator("#pick").setInputFiles({ name: "own.png", mimeType: "image/png", buffer: distinct(PNG) });
    await expect(page.locator("#grid button.open")).toHaveCount(2);
    await expect(page.locator(".uploading")).toHaveCount(0);

    await page.clock.fastForward(CHECK_MS * 2);
    await expect(page.locator("#new-photos")).toHaveText("1 new photo", { timeout: 20_000 });
  });
}

test("a hidden tab shows the number of new photos in its title and resets when visible", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const path = await createEvent(browser, "NewPhotosTitle");

  await page.clock.install();
  await page.goto(path);
  await joinAs(page, "Alma");
  const title = await page.title();
  expect(title).toContain("NewPhotosTitle");

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  const guest = await browser.newPage();
  await guest.goto(path);
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("button.open")).toHaveCount(1);

  await page.clock.fastForward(HIDDEN_CHECK_MS);
  await expect(page).toHaveTitle(`(1) ${title}`, { timeout: 45000 });

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page).toHaveTitle(title);
});

test("several waiting photos appear together, in the same order as a fresh load", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const path = await createEvent(browser, "NewPhotosMany");
  await page.clock.install();
  await page.goto(path);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(1);
  const firstId = await page.locator("button.open").first().getAttribute("data-id");

  const guest = await browser.newPage();
  await guest.goto(path);
  await joinAs(guest, "Cleo");
  const files = ["c1", "c2", "c3"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await guest.locator("#pick").setInputFiles(files);
  await expect(guest.locator("button.open")).toHaveCount(4);

  const button = page.locator("#new-photos");
  await page.clock.fastForward(CHECK_MS);
  await expect(button).toHaveText("3 new photos", { timeout: 20000 });
  await button.click();
  await expect(page.locator("button.open")).toHaveCount(4);
  await expect(button).toBeHidden();

  const ids = (p: import("@playwright/test").Page) =>
    p.locator("button.open").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));
  const shownOrder = await ids(page);
  await guest.reload();
  await expect(guest.locator("button.open")).toHaveCount(4);
  expect(shownOrder).toEqual(await ids(guest));
  expect(shownOrder[3]).toBe(firstId);
});
