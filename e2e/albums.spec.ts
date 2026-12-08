import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("host makes an album, a guest uploads into it and the tabs filter", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `albums-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Albums party ${RUN}`;
  await host.goto("/host");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event", { hasText: name }).getByRole("textbox").inputValue();
  const path = new URL(link).pathname;

  await host.goto(path);
  await host.getByLabel("Your name").fill("Host");
  await host.getByRole("button", { name: "Continue" }).click();
  host.once("dialog", (d) => d.accept("Ceremony"));
  await host.getByRole("button", { name: "New album" }).click();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Ceremony"]);

  await page.goto(path);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await page.getByLabel("Album for new photos").selectOption({ label: "Ceremony" });
  await page.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(2);

  await page.getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
  await page.getByRole("button", { name: "All photos" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(2);

  await host.getByRole("button", { name: "Ceremony" }).click();
  host.once("dialog", (d) => d.accept());
  await host.getByRole("button", { name: "Delete album" }).click();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos"]);
  await expect(host.locator("#grid figure:visible")).toHaveCount(2);
});
