import { createHash, createHmac, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql, STRIPE_WEBHOOK_SECRET } from "./worker";

const RUN = randomBytes(4).toString("hex");

test("a host sees their prepaid events, what a pack costs, and uses one on an event", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const email = `packs-${RUN}@example.com`;
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  runSql(`INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_${RUN}', 1, '${email}', 'guests_250', ${Date.now()}), ('cs_${RUN}', 2, '${email}', 'guests_250', ${Date.now()})`);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('${email}', 'Pack ${RUN}', '2027-01-15', '${randomBytes(16).toString("hex")}', ${Date.now()})`);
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

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Pack party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  const use = host.getByRole("button", { name: "Use 1 of your 2 prepaid events" });
  expect((await use.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await use.click();
  await expect(host.locator("#payment-done")).toHaveText("You used a prepaid event. Your event now has room for 250 guests.");
  await expect(host.getByText("Paid · 0 of 250 guests")).toBeVisible();
  await host.goto("/host/packs");
  await expect(host.locator("#pack-left")).toHaveText("1 of 2 prepaid events left");
  await context.close();
});

async function sendStripeEvent(event: object) {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest("hex");
  return (await fetch(`${BASE_URL}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${signature}` }, body })).status;
}

test("a host whose pack was refunded in Stripe is no longer offered its events", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const email = `refunded-${RUN}@example.com`;
  const paymentIntent = `pi_refunded_${RUN}`;
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  const session = { id: `cs_refunded_${RUN}`, amount_total: 17900, currency: "usd", payment_status: "paid", payment_intent: paymentIntent, metadata: { kind: "pack", host_email: email } };
  expect(await sendStripeEvent({ type: "checkout.session.completed", data: { object: session } })).toBe(204);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Refunded party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  const eventUrl = host.url();
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  await expect(host.getByRole("button", { name: "Use 1 of your 5 prepaid events" })).toBeVisible();

  const charge = { id: `ch_refunded_${RUN}`, object: "charge", payment_intent: paymentIntent, amount: 17900, amount_refunded: 17900, refunded: true };
  expect(await sendStripeEvent({ type: "charge.refunded", data: { object: charge } })).toBe(204);
  await host.goto("/host");
  await expect(host.getByText(`Refunded party ${RUN}`).first()).toBeVisible();
  await expect(host.getByText(/prepaid events? left/)).toHaveCount(0);
  await host.goto(eventUrl);
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  await expect(host.getByRole("button", { name: /prepaid event/ })).toHaveCount(0);
  await context.close();
});

test("a visitor finds event packs on the pricing page and is asked to sign in", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/pricing`);
  const link = page.getByRole("link", { name: "See event packs" });
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await link.click();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
  await context.close();
});

test("a host is offered a refund for an unused pack bought today, but not for one bought 15 days ago", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const email = `refund-button-${RUN}@example.com`;
  const fifteenDaysAgo = Date.now() - 15 * 24 * 60 * 60 * 1000;
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  runSql(`INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_old_${RUN}', 1, '${email}', 'guests_250', ${fifteenDaysAgo})`);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/packs");
  await expect(host.locator("#pack-left")).toHaveText("1 of 1 prepaid events left");
  await expect(host.getByRole("button", { name: /^Refund/ })).toHaveCount(0);

  runSql(`INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_new_${RUN}', 1, '${email}', 'guests_250', ${Date.now()}), ('cs_new_${RUN}', 2, '${email}', 'guests_250', ${Date.now()})`);
  await host.reload();
  const refund = host.getByRole("button", { name: "Refund your pack" });
  await expect(refund).toBeVisible();
  await expect(host.getByText("you can get a full refund for 14 more days")).toBeVisible();
  expect((await refund.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});
