import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("guests comment on a photo and the host deletes the comment", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `comments-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Comments party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();
  await page.getByLabel("Add a comment").fill("<b>Lovely</b>");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments p")).toHaveText("Cleo<b>Lovely</b>");
  await expect(page.locator("#comments button")).toHaveCount(0);

  await host.goto(path);
  await host.locator("button.open").click();
  await expect(host.locator("#comments p")).toHaveText(/<b>Lovely<\/b>/);
  await host.getByRole("button", { name: "Delete comment" }).click();
  await expect(host.locator("#comments p")).toHaveCount(0);

  await page.reload();
  await page.locator("button.open").click();
  await expect(page.locator("#comments p")).toHaveCount(0);
});

test("comment form fits the viewer on a 360px phone", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'commentfit-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Comment fit ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(new URL(link).pathname);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await page.locator("button.open").click();
  await expect(page.locator("#viewer")).toBeVisible();
  const input = (await page.locator("#comment-input").boundingBox())!;
  const post = (await page.locator("#comment-form button").boundingBox())!;
  const viewer = (await page.locator("#viewer").boundingBox())!;
  expect(input.width).toBeGreaterThan(post.width);
  expect(input.x).toBeGreaterThanOrEqual(viewer.x);
  expect(post.x + post.width).toBeLessThanOrEqual(viewer.x + viewer.width);
  expect(input.height).toBeGreaterThanOrEqual(44);
  expect(post.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator("#comment-input")).toHaveAttribute("placeholder", "Add a comment…");
});
