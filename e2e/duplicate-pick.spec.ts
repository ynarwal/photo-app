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

test("the same photo picked twice gets one tile and one upload", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('dup-${RUN}@example.com', 'Dup ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  const path = join(mkdtempSync(join(tmpdir(), "dup-")), "same.png");
  writeFileSync(path, PNG);

  let uploads = 0;
  await page.route("**/photos", (route) => {
    if (route.request().method() === "POST") uploads++;
    return route.continue();
  });
  await page.goto(`/e/${token}`);
  await joinAs(page, `Dee ${RUN}`);
  await page.locator("#pick").setInputFiles([path, path]);

  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
  expect(uploads).toBe(1);
});
