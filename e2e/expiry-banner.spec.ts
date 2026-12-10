import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const RUN = randomBytes(3).toString("hex");

function seed(token: string, daysLeft: number) {
  const sql = `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('exp-${RUN}@example.com', 'Expiry ${RUN}', '2027-01-15', '${token}', ${Date.now()}, ${Date.now() + daysLeft * 86400_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
}

test("the band's days-left button opens the expiry sheet only near expiry", async ({ page }) => {
  const near = randomBytes(16).toString("hex");
  const far = randomBytes(16).toString("hex");
  seed(near, 5);
  seed(far, 60);

  await page.context().addCookies([{ name: "guest_name", value: "Cleo", url: "http://localhost:8787" }]);
  await page.goto(`/e/${far}`);
  await expect(page.locator("#expiry-sheet")).toHaveCount(0);
  await expect(page.locator("button#days-left")).toHaveCount(0);
  await expect(page.locator("#expiry-banner")).toHaveCount(0);

  await page.goto(`/e/${near}`);
  await expect(page.locator("#expiry-banner")).toHaveCount(0);
  await expect(page.locator("#expiry-sheet")).toBeHidden();
  await page.getByRole("button", { name: /days left/ }).click();
  await expect(page.locator("#expiry-sheet")).toBeVisible();
  await expect(page.locator("#expiry-sheet")).toContainText("will be deleted on");
  await expect(page.getByRole("link", { name: "Download all" }).and(page.locator("#expiry-download"))).toHaveAttribute("href", `/e/${near}/photos.zip`);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("#expiry-sheet")).toBeHidden();
});
