import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { expectInsideContainer, saveScreenshot } from "./layout";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(fits).toBe(true);
}

test("login, host and event pages fit a 360px screen with tappable controls", async ({ browser, page }) => {
  await page.goto("/login");
  await expectNoSidewaysScroll(page);

  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'mobile-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Mobile party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const card = host.locator("section.event");
  const link = await card.locator(".copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  for (const tab of ["Share", "Look", "Settings", "Stats"] as const) {
    await goToHostPage(host, tab);
    await expectNoSidewaysScroll(host);
    for (const button of await host.getByRole("button").all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  }

  await page.goto(new URL(link).pathname);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  const sheet = page.locator("#name-sheet");
  const nameInput = sheet.getByLabel("Your name");
  const choose = sheet.getByRole("button", { name: "Choose photos" });
  expect((await nameInput.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await nameInput.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
  expect((await choose.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expectNoSidewaysScroll(page);
  await nameInput.fill("Cleo");
  await choose.click();
  await chooser;
  await expect(page.getByRole("button", { name: "Add photos" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.locator("#me").click();
  const input = page.locator("#me-sheet").getByLabel("Your name");
  expect((await input.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await input.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
});

test("event page is dark with an accent Add photos button", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'theme-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: "dark" });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Theme party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  const guest = await browser.newContext({ viewport: VIEWPORT, colorScheme: "dark" });
  const page = await guest.newPage();
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const add = page.getByRole("button", { name: "Add photos" });
  await add.waitFor();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(15, 15, 15)");
  expect(await add.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 186, 0)");
  await expectNoSidewaysScroll(page);
});

test("guest taps a round floating Add photos button and uploaded photos appear", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'upload-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Upload party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.clock.install();
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const add = page.getByRole("button", { name: "Add photos" });
  await expect(add).toBeInViewport();
  expect((await add.boundingBox())!.height).toBe(72);
  expect((await add.boundingBox())!.width).toBe(72);

  const chooser = page.waitForEvent("filechooser");
  await add.click();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  await (await chooser).setFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(png) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(png) },
  ]);
  await expect(page.locator("#status")).toBeVisible();
  await expect(page.locator("#status")).toHaveText(/Uploading \d of 2|All 2 uploaded/);
  await expect(page.locator("button.open")).toHaveCount(2);
  await expect(page.locator("#status")).toHaveText("All 2 uploaded");
  for (const selector of [".tab", "#album-tools button", "button.like", "#comments button"]) {
    for (const control of await page.locator(selector).all()) {
      if (!(await control.isVisible())) continue;
      const box = (await control.boundingBox())!;
      expect(box.height, selector).toBeGreaterThanOrEqual(44);
      expect(box.width, selector).toBeGreaterThanOrEqual(44);
    }
  }
  await expect(add).toBeInViewport();
  await page.clock.fastForward(12_000);
  await expect(page.locator("#status")).toBeHidden();
});

for (const scheme of ["light", "dark"] as const) {
  test(`pages stay inside their cards and are screenshotted in ${scheme} mode`, async ({ browser }) => {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'layout-${scheme}-${RUN}@example.com', ${Date.now() + 3600_000})`;
    runSql(sql);
    const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: scheme });
    const anon = await context.newPage();
    await anon.goto("/login");
    await expectInsideContainer(anon);
    await saveScreenshot(anon, "login", scheme);

    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    const host = await context.newPage();
    await host.goto("/host/new");
    await expectInsideContainer(host);
    await saveScreenshot(host, "host-new", scheme);
    await host.getByLabel("Event name").fill(`Layout ${scheme} ${RUN}`);
    await host.getByLabel("Date").fill("2027-01-15");
    await host.getByRole("button", { name: "Create event" }).click();
    const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
    await expectInsideContainer(host);
    await saveScreenshot(host, "host-event", scheme);
    for (const tab of ["Look", "Settings", "Stats"] as const) {
      await goToHostPage(host, tab);
      await expectInsideContainer(host);
    }

    const guestContext = await browser.newContext({ viewport: VIEWPORT, colorScheme: scheme });
    const guest = await guestContext.newPage();
    await guest.goto(new URL(link).pathname);
    await expectInsideContainer(guest);
    await joinAs(guest, "Cleo");
    await guest.getByRole("button", { name: "Add photos" }).waitFor();
    await expectInsideContainer(guest);
    await saveScreenshot(guest, "guest-event", scheme);
  });
}
