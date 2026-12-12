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

test("the name pill counts the guest's own photos as uploads finish", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('pill-${RUN}@example.com', 'Pill ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );

  await page.goto(`/e/${token}`);
  await joinAs(page, "Priya");
  await expect(page.locator("#me-count")).toBeHidden();

  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("#me-count")).toHaveText("2");
  await expect(page.locator("#me")).toHaveAccessibleName("Change your name, now Priya, 2 photos added");

  await page.reload();
  await expect(page.locator("#me-count")).toHaveText("2");
});
