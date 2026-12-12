import { distinct } from "./worker";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a guest can filter to Mine and delete their own photo only", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'mine-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Mine party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto(path);
  await joinAs(otherPage, "Dee");
  await otherPage.locator("#pick").setInputFiles([{ name: "d.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(otherPage.locator("#grid figure")).toHaveCount(1);

  await page.goto(path);
  await joinAs(page, "Eve");
  await page.locator("#pick").setInputFiles([{ name: "e.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await page.reload();
  await expect(page.locator("#grid figure")).toHaveCount(2);

  await page.getByRole("button", { name: "Mine" }).click();
  await expect(page).toHaveURL(/mine=1/);
  await expect(page.locator("#grid figure")).toHaveCount(1);

  await page.locator("#grid button.open").click();
  await page.getByRole("button", { name: "Delete photo" }).click();
  await page.locator("#delete-confirm").click();
  await expect(page.locator("#grid figure")).toHaveCount(0);

  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await page.locator("#grid button.open").click();
  await expect(page.getByRole("button", { name: "Delete photo" })).toBeHidden();
});

test("Mine on a fresh guest shows a line pointing at the shutter", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'mine-empty-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Mine empty ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto(path);
  await joinAs(otherPage, "Dee");
  await otherPage.locator("#pick").setInputFiles([{ name: "d.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(otherPage.locator("#grid figure")).toHaveCount(1);

  await page.goto(path);
  await joinAs(page, "Eve");
  await page.getByRole("button", { name: "Mine" }).click();
  await expect(page).toHaveURL(/mine=1/);
  await expect(page.locator("#grid figure")).toHaveCount(0);
  await expect(page.getByText("Photos you add show up here")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Photos you add show up here")).toBeVisible();
  await page.getByRole("button", { name: "All photos" }).click();
  await expect(page.getByText("Photos you add show up here")).toBeHidden();
});
