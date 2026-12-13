import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("picking a photo the event already has sends no file", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('known-${RUN}@example.com', 'Known ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  const path = join(mkdtempSync(join(tmpdir(), "known-")), "same.png");
  writeFileSync(path, PNG);

  let fileUploads = 0;
  await page.route("**/photos", (route) => {
    if (route.request().method() === "POST") fileUploads++;
    return route.continue();
  });
  await page.goto(`/e/${token}`);
  await joinAs(page, `Kim ${RUN}`);
  await page.locator("#pick").setInputFiles(path);
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(1, { timeout: 30_000 });
  expect(fileUploads).toBe(1);

  await page.reload();
  await page.locator("#pick").setInputFiles(path);
  await expect(page.locator("#grid .uploading")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("#grid figure")).toHaveCount(1);
  expect(fileUploads).toBe(1);
});
