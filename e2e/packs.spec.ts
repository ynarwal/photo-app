import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(4).toString("hex");

test("a host sees their prepaid events on the home page and what a pack costs", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const email = `packs-${RUN}@example.com`;
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  runSql(`INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_${RUN}', 1, '${email}', 'guests_250', ${Date.now()}), ('cs_${RUN}', 2, '${email}', 'guests_250', ${Date.now()})`);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");
  await host.setViewportSize({ width: 1280, height: 800 });
  const prepaidBox = (await host.getByRole("link", { name: "2 prepaid events left" }).boundingBox())!;
  const newEventBox = (await host.locator("a.new-event").boundingBox())!;
  expect(prepaidBox.y + prepaidBox.height, "on a wide screen the link sits above New event, not beside it").toBeLessThanOrEqual(newEventBox.y);
  await host.setViewportSize({ width: 360, height: 740 });
  await host.getByRole("link", { name: "2 prepaid events left" }).click();
  await expect(host).toHaveURL(/\/host\/packs$/);
  await expect(host.locator("#pack-left")).toHaveText("2 of 2 prepaid events left");
  await expect(host.getByRole("heading", { name: "5 events for $179" })).toBeVisible();
  await expect(host.getByRole("button", { name: "Buy 5 events" })).toBeVisible();
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});
