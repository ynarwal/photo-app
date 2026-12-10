import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const HOST_SWITCH = "Let guests find photos they're in";

test.use({ viewport: { width: 360, height: 740 } });

test("guests opt in to photos I'm in only when the host turned it on", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'faces-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Faces party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#menu-btn").click();
  await page.locator("#me").click();
  await expect(page.locator("#optin-switch")).toHaveCount(0);
  await page.locator("#me-close").click();

  await host.getByRole("switch", { name: HOST_SWITCH }).check();
  await expect(host.getByRole("switch", { name: HOST_SWITCH })).toBeChecked();

  await page.goto(path);
  await page.locator("#menu-btn").click();
  await page.locator("#me").click();
  const guestSwitch = page.getByRole("switch", { name: /Find photos I'm in/ });
  await expect(page.getByText("Your face will be matched in this event's photos")).toBeVisible();
  await expect(guestSwitch).not.toBeChecked();
  await guestSwitch.check();
  await expect(page.locator("#optin-status")).toHaveText("");

  await page.reload();
  await page.locator("#menu-btn").click();
  await page.locator("#me").click();
  await expect(guestSwitch).toBeChecked();
  await guestSwitch.uncheck();

  await page.reload();
  await page.locator("#menu-btn").click();
  await page.locator("#me").click();
  await expect(guestSwitch).not.toBeChecked();
});
