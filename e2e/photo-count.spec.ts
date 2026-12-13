import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: { width: 375, height: 667 } });

test("the counter is right after uploads, a tab switch and a delete", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('count-${RUN}@example.com', 'Count ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  const eventId = runSql(`SELECT id FROM events WHERE share_token = '${token}'`).match(/"id":\s*(\d+)/)![1];
  runSql(
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('other${RUN}', ${eventId}, 'Sam', 'image/jpeg', 1000)`,
  );

  await page.goto(`/e/${token}`);
  await joinAs(page, "Priya");
  const counter = page.locator("#counter");
  await expect(counter).toHaveAccessibleName("1 photo");

  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(counter).toHaveAccessibleName("3 photos");

  await page.locator("#tabs .tab", { hasText: "Mine" }).click();
  await expect(counter).toHaveAccessibleName("2 photos");
  await page.locator("#tabs .tab", { hasText: "All photos" }).click();
  await expect(counter).toHaveAccessibleName("3 photos");

  await page.locator("figure[data-mine='1'] button.open").first().click();
  await page.locator("#delete").click();
  await page.locator("#delete-confirm").click();
  await expect(counter).toHaveAccessibleName("2 photos");
  await page.locator("#tabs .tab", { hasText: "Mine" }).click();
  await expect(counter).toHaveAccessibleName("1 photo");
});
