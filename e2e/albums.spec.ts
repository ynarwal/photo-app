import { distinct } from "./worker";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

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
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Albums party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await host.goto(path);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "New album" }).click();
  await host.getByLabel("Album name").fill("Ceremony");
  await host.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Ceremony", "Guestbook"]);

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await page.getByRole("button", { name: "Ceremony" }).click();
  await page.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(2);

  await page.getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: "Ceremony" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
  await page.getByRole("button", { name: "All photos" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(2);

  await host.getByRole("button", { name: "Ceremony" }).click();
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "Delete album" }).click();
  await host.locator("#album-delete-confirm").click();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Guestbook"]);
  await expect(host.locator("#grid figure:visible")).toHaveCount(2);
});
