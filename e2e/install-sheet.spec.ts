import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0 Mobile/15E148 Safari/604.1";

test.use({ viewport: { width: 375, height: 667 } });

function newEvent(label: string): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('install-${RUN}@example.com', '${label} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  return token;
}

test.describe("iPhone Safari", () => {
  test.use({ userAgent: IPHONE_SAFARI });

  test("shows the add-to-home-screen sheet once after the first upload", async ({ page }) => {
    const token = newEvent("Install");
    await page.goto(`/e/${token}`);
    await joinAs(page, `Ivy ${RUN}`);
    await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);

    const sheet = page.locator("#install-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("Add to Home Screen");
    await sheet.getByRole("button", { name: "Not now" }).click();
    await expect(sheet).toBeHidden();

    await page.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) }]);
    await expect(page.locator("#grid figure")).toHaveCount(2);
    await expect(sheet).toBeHidden();
  });
});

test.describe("iPhone Chrome", () => {
  test.use({ userAgent: IPHONE_CHROME });

  test("never shows the sheet", async ({ page }) => {
    const token = newEvent("NoInstall");
    await page.goto(`/e/${token}`);
    await joinAs(page, `Ned ${RUN}`);
    await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
    await expect(page.locator("#grid figure")).toHaveCount(1);
    await expect(page.locator("#install-sheet")).toBeHidden();
  });
});
