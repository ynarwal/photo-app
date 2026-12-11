import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a Just me event lets the host add photos but shows viewers no upload controls", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'justme-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Hike ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByLabel("Just me").check();
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await host.goto(path);
  await expect(host.getByRole("button", { name: "Add photos" })).toBeVisible();
  await host.locator("#pick").setInputFiles([{ name: "h.png", mimeType: "image/png", buffer: PNG }]);
  await expect(host.locator("#grid figure")).toHaveCount(1);

  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Add photos" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Mine" })).toHaveCount(0);
  await expect(page.locator("#name-sheet")).not.toBeVisible();
});

test("a viewer of a Just me event gives a name on their first like, then likes and comments", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'justme-react-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Walk ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByLabel("Just me").check();
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  await host.goto(path);
  await host.locator("#pick").setInputFiles([{ name: "h.png", mimeType: "image/png", buffer: PNG }]);
  await expect(host.locator("#grid figure")).toHaveCount(1);

  await page.goto(path);
  await page.locator("button.open").click();
  await page.locator("#like-full").click();
  const sheet = page.locator("#name-sheet");
  await expect(sheet.getByRole("heading", { name: "What's your name?" })).toBeVisible();
  await sheet.getByLabel("Your name").fill("Cleo");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#like-full .n")).toHaveText("1");

  await page.locator("#comments-btn").click();
  await page.getByLabel("Add a comment").fill("Lovely");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments")).toContainText("Lovely");
  await expect(sheet).not.toBeVisible();
});
