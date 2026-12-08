import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = Date.now() + 60 * 60 * 1000;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${expiresAt})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

async function createEvent(host: Page, name: string): Promise<string> {
  await host.goto("/host");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event", { hasText: name }).getByRole("textbox").inputValue();
  return new URL(link).pathname;
}

test("each event is visible only through its own link", async ({ browser, page }) => {
  const wedding = `Ana's wedding ${RUN}`;
  const trip = `Ben's trip ${RUN}`;
  const ana = await signedInHost(browser, `ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `ben-${RUN}@example.com`);
  const weddingPath = await createEvent(ana, wedding);
  await createEvent(ben, trip);

  await page.goto(weddingPath);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: wedding })).toBeVisible();
  await expect(page.getByText(trip)).toHaveCount(0);

  await ana.goto("/host");
  await expect(ana.getByText(trip)).toHaveCount(0);

  const guessed = await page.goto(`/e/${randomBytes(16).toString("hex")}`);
  expect(guessed?.status()).toBe(404);
  const malformed = await page.goto("/e/not-a-token");
  expect(malformed?.status()).toBe(404);
});
