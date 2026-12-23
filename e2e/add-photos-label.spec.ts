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

test("a first-time guest sees the shutter hint once, not after a reload, and can tap it to add photos", async ({ page, browser }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('hint-${RUN}@example.com', 'Hint ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );

  await page.goto(`/e/${token}`);
  await joinAs(page, `Hana ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);

  const other = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const guest = await other.newPage();
  await guest.goto(`/e/${token}`);
  const hint = guest.getByRole("status").filter({ hasText: "Tap to add your photos" });
  await expect(hint).toBeVisible();
  await guest.mouse.click(10, 100);
  await expect(hint).toBeHidden();

  await guest.reload();
  await expect(guest.locator("#shutter-hint")).toBeHidden();
  await expect(guest.locator("#shutter-hint")).toHaveText("");
  await other.close();

  const third = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const newcomer = await third.newPage();
  await newcomer.goto(`/e/${token}`);
  await newcomer.getByText("Tap to add your photos").click();
  await expect(newcomer.locator("#name-sheet")).toBeVisible();
  await expect(newcomer.locator("#viewer")).toBeHidden();
  await expect(newcomer.locator("#shutter-hint")).toHaveText("");
  await third.close();
});
