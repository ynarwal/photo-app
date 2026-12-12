import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test("host copies an event link from the list, and expired events have no button", async ({ browser }) => {
  const sessionToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
  const email = `copyrow-${RUN}@example.com`;
  const liveToken = randomBytes(16).toString("hex");
  const expiredToken = randomBytes(16).toString("hex");
  const now = Date.now();
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${now + 3600_000})`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('${email}', 'Live ${RUN}', '2099-01-15', '${liveToken}', ${now}, ${now + 30 * 86400_000})`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('${email}', 'Gone ${RUN}', '2099-01-16', '${expiredToken}', ${now - 100 * 86400_000}, ${now - 1000})`);

  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
  await context.addCookies([{ name: "session", value: sessionToken, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");

  const expired = host.locator(".row-wrap", { hasText: `Gone ${RUN}` });
  await expect(expired).toBeVisible();
  await expect(expired.getByRole("button")).toHaveCount(0);

  await host.getByRole("button", { name: `Copy link for Live ${RUN}` }).click();
  await expect(host.getByRole("status")).toHaveText("Copied");
  const copied = await host.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(new RegExp(`/e/${liveToken}$`));
  await expect(host).toHaveURL(/\/host$/);
});
