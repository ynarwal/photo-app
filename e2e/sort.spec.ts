import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("switching to Oldest reverses the grid and the uploader filter narrows it", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'sort-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Sort party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await page.waitForTimeout(20);
  await page.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await page.reload();

  const order = () => page.locator("#grid button.open").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));
  const newest = await order();
  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByLabel("Oldest", { exact: true }).check();
  await expect(page).toHaveURL(/sort=oldest/);
  expect(await order()).toEqual([...newest].reverse());
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove sort: Oldest" })).toBeVisible();
  await page.getByRole("button", { name: "Filter and sort" }).click();
  await expect(page.getByLabel("Oldest", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Close" }).click();
  expect(await order()).toEqual([...newest].reverse());

  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByLabel("Cleo", { exact: true }).check();
  await expect(page).toHaveURL(/by=Cleo/);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await page.getByRole("button", { name: "Remove filter: photos by Cleo" }).click();
  await expect(page).not.toHaveURL(/by=/);
});
