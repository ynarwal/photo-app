import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const RUN = randomBytes(3).toString("hex");
const TOKEN = randomBytes(16).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: { width: 360, height: 740 } });

test("a guest can ask for new-photo emails after uploading", async ({ page }) => {
  const sql = `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('digest-${RUN}@example.com', 'Digest ${RUN}', '2027-01-15', '${TOKEN}', ${Date.now()})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  await page.goto(`/e/${TOKEN}`);
  await page.getByLabel("Your name").fill("Dee");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#digest")).toBeHidden();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await page.getByLabel("Email me when new photos are added").fill(`dee-${RUN}@example.com`);
  await page.getByRole("button", { name: "Notify me" }).click();
  await expect(page.getByText("Thanks!")).toBeVisible();
});
