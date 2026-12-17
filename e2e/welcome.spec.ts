import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

test("a guest sees the host's cover and welcome note with the upload button above the fold", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'welcome-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Welcome party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await expect(page.locator(".event-cover")).toHaveCount(0);

  await host.reload();
  await host.getByRole("button", { name: /^Welcome note/ }).click();
  await host.getByRole("textbox", { name: "Welcome note" }).fill("Thanks for coming!\nAdd your photos below.");
  await host.getByRole("textbox", { name: "Signed" }).fill("Maya & Theo");
  await host.locator("#cover-change").click();
  await host.locator("#cover-grid .tile").first().click();
  await expect(host.locator(".cover-preview")).toHaveAttribute("src", /thumb$/);

  await page.reload();
  await expect(page.locator(".event-cover")).toBeVisible();
  await expect(page.locator(".welcome")).toContainText("Thanks for coming!");
  await expect(page.locator(".welcome br")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "From Maya & Theo" })).toBeVisible();
  const add = await page.locator("#add").boundingBox();
  expect(add!.y + add!.height).toBeLessThanOrEqual(VIEWPORT.height);
});

test("the first grid row starts in the top 60% of the screen and a dismissed note stays hidden", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'welcome2-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: { width: 390, height: 705 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Cover strip ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-16");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.setViewportSize({ width: 390, height: 705 });
  await page.goto(path);
  await joinAs(page, "Dana");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);

  await host.reload();
  await host.getByRole("button", { name: /^Welcome note/ }).click();
  await host.getByRole("textbox", { name: "Welcome note" }).fill("Welcome to our weekend! ".repeat(6).slice(0, 140));
  await host.locator("#cover-change").click();
  await host.locator("#cover-grid .tile").first().click();
  await expect(host.locator(".cover-preview")).toHaveAttribute("src", /thumb$/);

  await page.reload();
  await expect(page.locator(".event-cover")).toBeVisible();
  const cover = await page.locator(".event-cover").boundingBox();
  expect(cover!.width / cover!.height).toBeCloseTo(4 / 3, 1);
  expect(cover!.x).toBe(0);
  expect(cover!.width).toBe(page.viewportSize()!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  // Under a cover the note is one full-width line above the photos, so they stay in the top 60%.
  const note = await page.locator("#welcome").boundingBox();
  expect(note!.y).toBeLessThanOrEqual(705 * 0.6);
  expect(note!.width).toBe(page.viewportSize()!.width);
  expect(note!.height).toBeLessThan(80);
  const below = await page.locator("#grid figure").first().boundingBox();
  expect(below!.y).toBeGreaterThanOrEqual(note!.y + note!.height);
  expect(below!.y).toBeLessThanOrEqual(705 * 0.6);
  for (const name of ["Read", "Got it"]) {
    const button = await page.locator("#welcome").getByRole("button", { name }).boundingBox();
    expect(button!.height).toBeGreaterThanOrEqual(44);
  }

  await page.locator("#welcome").getByRole("button", { name: "Read" }).click();
  await expect(page.locator("#welcome").getByRole("button", { name: "Read" })).toHaveCount(0);
  await expect(page.locator("#welcome-from")).toBeVisible();
  expect((await page.locator("#welcome").boundingBox())!.height).toBeGreaterThan(note!.height);

  await expect(page.locator("#welcome")).toHaveAttribute("aria-labelledby", "welcome-from");
  await page.locator("#welcome").getByRole("button", { name: "Got it" }).click();
  await expect(page.locator(".welcome")).toBeHidden();
  await page.reload();
  await expect(page.locator(".welcome")).toBeHidden();
  await expect(page.locator(".event-cover")).toBeVisible();
  const row = await page.locator("#grid figure").first().boundingBox();
  expect(row!.y).toBeLessThanOrEqual(705 * 0.6);
});

test("the host event page shows one small cover preview and picks a cover from a sheet", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'welcome3-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Cover sheet ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-17");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Eve");
  const files = [1, 2, 3].map((n) => ({ name: `p${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("#grid figure")).toHaveCount(3);

  await host.reload();
  await expect(host.locator(".cover-row")).toContainText("No cover");
  await expect(host.locator("section.event img.cover-preview")).toHaveCount(0);
  await host.getByRole("button", { name: /^Welcome note/ }).click();
  const thumb = await host.locator("dialog.sheet .cover-preview").boundingBox();
  const label = await host.locator("dialog.sheet .cover-row > span:not(.cover-preview)").boundingBox();
  const change = await host.locator("#cover-change").boundingBox();
  const coverRow = await host.locator("dialog.sheet .cover-row").boundingBox();
  expect(thumb!.width).toBe(56);
  expect(label!.height).toBeLessThanOrEqual(thumb!.height);
  expect(change!.width).toBeLessThan(coverRow!.width / 2);
  await host.locator("#cover-change").click();
  await expect(host.locator("#cover-grid .tile")).toHaveCount(3);
  await expect(host.locator("section.event img.cover-preview")).toHaveCount(0);
  await host.locator("#cover-grid .tile").first().click();
  await expect(host.locator("section.event img.cover-preview")).toHaveCount(1);

  await page.reload();
  await expect(page.locator(".event-cover")).toBeVisible();

  await host.locator("#cover-change").click();
  await host.getByRole("button", { name: "No cover" }).click();
  await expect(host.locator("section.event img.cover-preview")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".event-cover")).toHaveCount(0);
});

test("closing the welcome note with unsaved text asks before discarding", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'welcome4-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Discard note ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-18");
  await host.getByRole("button", { name: "Create event" }).click();

  const sheet = host.locator("#welcome-sheet");
  const note = host.getByRole("textbox", { name: "Welcome note" });
  const open = () => host.getByRole("button", { name: /^Welcome note/ }).click();
  const messages: string[] = [];
  let accept = false;
  host.on("dialog", (d) => {
    messages.push(d.message());
    return accept ? d.accept() : d.dismiss();
  });

  await open();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).not.toBeVisible();
  expect(messages).toEqual([]);

  await open();
  await note.fill("Not saved yet");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeVisible();
  expect(messages).toEqual(["Discard changes?"]);
  await expect(note).toHaveValue("Not saved yet");

  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast")).toHaveText("Saved");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).not.toBeVisible();
  expect(messages).toHaveLength(1);

  await open();
  await note.fill("Changed my mind");
  accept = true;
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).not.toBeVisible();
  await open();
  await expect(note).toHaveValue("Not saved yet");
});

test("the welcome note shows a live character count that warns near the limit", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'welcome5-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Note count ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-19");
  await host.getByRole("button", { name: "Create event" }).click();

  await host.getByRole("button", { name: /^Welcome note/ }).click();
  const note = host.getByRole("textbox", { name: "Welcome note" });
  const count = host.locator("#welcome-sheet .char-count");
  await expect(count).toHaveText("0 / 280");
  const calm = await count.evaluate((el) => getComputedStyle(el).color);

  await note.fill("x".repeat(120));
  await expect(count).toHaveText("120 / 280");
  expect(await count.evaluate((el) => getComputedStyle(el).color)).toBe(calm);

  await note.fill("x".repeat(260));
  await expect(count).toHaveText("260 / 280");
  expect(await count.evaluate((el) => getComputedStyle(el).color)).not.toBe(calm);
});
