import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");

test("the host moves between the list, event settings and the event", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'nav-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host");
  await expect(page.getByRole("heading", { name: "Your events" })).toBeVisible();
  await expect(page.getByText("No events yet")).toBeVisible();
  await page.getByRole("link", { name: "New event" }).click();
  await expect(page).toHaveURL(/\/host\/new$/);
  await page.getByLabel("Event name").fill(`Nav ${RUN}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await page.getByRole("link", { name: "Manage" }).click();
  await expect(page).toHaveURL(/\/host\/events\/\d+$/);
  await page.getByRole("link", { name: "Your events" }).click();
  await expect(page).toHaveURL(/\/host$/);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.getByRole("link", { name: "New event" }).click();
  await expect(page).toHaveURL(/\/host\/new$/);
  await page.getByRole("link", { name: "Your events" }).click();
  await expect(page).toHaveURL(/\/host$/);

  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(new URL(link).pathname);
  await expect(guestPage.getByRole("link", { name: "Manage" })).toHaveCount(0);
});
