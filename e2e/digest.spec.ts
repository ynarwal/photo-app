import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const TOKEN = randomBytes(16).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: { width: 360, height: 740 } });

test("a guest can ask for new-photo emails after uploading", async ({ page }) => {
  const sql = `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('digest-${RUN}@example.com', 'Digest ${RUN}', '2027-01-15', '${TOKEN}', ${Date.now()})`;
  runSql(sql);
  await page.goto(`/e/${TOKEN}`);
  await joinAs(page, "Dee");
  await expect(page.locator("#digest")).toBeHidden();
  const link = page.getByRole("button", { name: "Email me when new photos are added" });
  await expect(link).toBeHidden();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  for (const view of ["Albums", "Guestbook"]) {
    await page.locator("#tabs").getByRole("button", { name: view }).click();
    await expect(link).toBeHidden();
  }
  await page.locator("#tabs").getByRole("button", { name: "All photos" }).click();
  await expect(link).toBeVisible();
  await link.click();
  const sheet = page.getByRole("dialog", { name: "New photos by email" });
  await sheet.getByLabel("Your email").fill(`dee-${RUN}@example.com`);
  await page.route("**/digest", (route) => route.abort());
  await sheet.getByRole("button", { name: "Notify me" }).click();
  await expect(page.locator("#digest-status")).toHaveText("No connection. Try again when you’re back online.");
  await page.unroute("**/digest");
  await sheet.getByRole("button", { name: "Notify me" }).click();
  await expect(page.getByText("Thanks!")).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(link).toBeHidden();
});
