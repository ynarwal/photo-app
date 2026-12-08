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
  await host.goto("/host");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event", { hasText: name }).getByRole("textbox").inputValue();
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
  await host.getByLabel("Your name").fill("Host");
  await host.getByRole("button", { name: "Continue" }).click();
  await host.locator("button.open").click();
  await expect(host.locator("#comments p")).toHaveText(/<b>Lovely<\/b>/);
  await host.getByRole("button", { name: "Delete comment" }).click();
  await expect(host.locator("#comments p")).toHaveCount(0);

  await page.reload();
  await page.locator("button.open").click();
  await expect(page.locator("#comments p")).toHaveCount(0);
});
