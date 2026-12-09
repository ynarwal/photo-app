import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("guests like and unlike a photo from the grid and the viewer", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `likes-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Likes party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  const gridLike = page.locator("figure button.like");
  await expect(gridLike.locator(".n")).toHaveText("0");
  await gridLike.click();
  await expect(gridLike).toHaveAttribute("aria-pressed", "true");
  await expect(gridLike.locator(".n")).toHaveText("1");

  await page.reload();
  await expect(page.locator("figure button.like .n")).toHaveText("1");
  await page.locator("button.open").click();
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#like-full").click();
  await expect(page.locator("#like-full .n")).toHaveText("0");
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "false");
  await expect(gridLike.locator(".n")).toHaveText("0");
});
