import { createHash, randomBytes } from "node:crypto";
import { sendStripeEvent } from "./stripe";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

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
  expect(prepaidBox.y, "on a wide screen the link sits under New event, not beside it").toBeGreaterThanOrEqual(newEventBox.y + newEventBox.height);
  await host.setViewportSize({ width: 360, height: 740 });
  await host.getByRole("link", { name: "2 prepaid events left" }).click();
  await expect(host).toHaveURL(/\/host\/packs$/);
  await expect(host.locator("#pack-left li")).toHaveText(["2 of 2 prepaid events left for over 50 guests"]);
  await expect(host.getByText("$65.50", { exact: true })).toBeVisible();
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
  await expect(host.locator("#payment-done")).toHaveText("You used a prepaid event. Your event now has room for over 50 guests.");
  await expect(host.getByText("Paid · 0 guests", { exact: true })).toBeVisible();
  await host.goto("/host/packs");
  await expect(host.locator("#pack-left li")).toHaveText(["1 of 2 prepaid events left for over 50 guests"]);
  await context.close();
});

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
  await expect(host.locator("#pack-left li")).toHaveText(["1 of 1 prepaid events left for over 50 guests"]);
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

function addSession(email: string) {
  const token = randomBytes(32).toString("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  return { name: "session", value: token, url: BASE_URL };
}

test("a host picks how many events and guests, sees the price follow, and sends that choice", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([addSession(`picker-${RUN}@example.com`)]);
  const host = await context.newPage();
  await host.goto("/host/packs");
  const total = host.locator(".quotes .quote:visible");
  const slider = host.getByRole("slider", { name: "How many events?" });
  await expect(total).toHaveText("$65.50 once. That’s $13.10 an event, and you save $49.45.");
  await expect(host.getByRole("radio", { name: "5 events, 43% off" })).toBeHidden();
  await expect(host.getByRole("radio", { name: /guests$/ })).toHaveCount(3);
  for (const [size, price] of [["Up to 25 guests", "$7.05"], ["Up to 50 guests", "$21.30"], ["Over 50 guests", "$65.50"]] as const) {
    await host.getByRole("radio", { name: size }).check();
    await expect(total).toContainText(`${price} once`);
  }

  await host.getByRole("button", { name: "More events" }).click();
  await expect(slider).toHaveAttribute("aria-valuetext", "6 events, 43% off");
  await expect(total).toContainText("$78.60");
  await host.getByRole("button", { name: "50% off from 20" }).click();
  await expect(total).toContainText("$229.80 once. That’s $11.49 an event");
  await expect(host.getByRole("button", { name: "50% off from 20" })).toHaveAttribute("aria-pressed", "true");
  await host.getByRole("radio", { name: "Up to 25 guests" }).check();
  await expect(total).toContainText("$24.80 once. That’s $1.24 an event");
  await slider.press("End");
  await expect(total).toContainText("$62.00");
  await expect(host.getByRole("button", { name: "More events" })).toHaveAttribute("aria-disabled", "true");
  await expect(host.locator(".settled-quote")).toHaveText(/^\$62\.00 once/);
  await slider.press("Home");
  await expect(total).toContainText("$5.22");
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await host.setViewportSize({ width: 320, height: 640 });
  const labelBox = (await host.locator(".count-slider label").boundingBox())!;
  expect(labelBox.height, "the question stays on one line on the narrowest phones").toBeLessThan(30);
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  let posted: string | null = null;
  await host.route("**/host/packs", (route) => {
    posted = route.request().postData();
    return route.fulfill({ body: "Checkout" });
  });
  await host.getByRole("button", { name: "Buy 3 events" }).click();
  await expect(host.getByText("Checkout")).toBeVisible();
  expect(Object.fromEntries(new URLSearchParams(posted ?? ""))).toEqual({ currency: "usd", events: "3", tier: "guests_25" });
  await context.close();
});

test("the slider's controls stay disabled until the picker's script has wired them up", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([addSession(`picker-wait-${RUN}@example.com`)]);
  const host = await context.newPage();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await host.route(/pack-picker[^/]*\.js/, async (route) => {
    await held;
    await route.continue();
  });
  await host.goto("/host/packs", { waitUntil: "commit" });
  const more = host.getByRole("button", { name: "More events" });
  await expect(more).toBeDisabled();
  await expect(host.getByRole("slider", { name: "How many events?" })).toBeDisabled();
  await expect(host.getByRole("button", { name: "50% off from 20" })).toBeDisabled();

  release();
  await expect(more).toBeEnabled();
  await expect(host.getByRole("slider", { name: "How many events?" })).toBeEnabled();
  await more.click();
  await expect(host.getByRole("slider", { name: "How many events?" })).toHaveAttribute("aria-valuetext", "6 events, 43% off");
  await context.close();
});

test("the price still follows the choice without scripts", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, javaScriptEnabled: false });
  await context.addCookies([addSession(`picker-plain-${RUN}@example.com`)]);
  const host = await context.newPage();
  await host.goto("/host/packs");
  await expect(host.getByRole("slider")).toHaveCount(0);
  await host.getByRole("radio", { name: "10 events, 45% off" }).check();
  await host.getByRole("radio", { name: "Up to 50 guests" }).check();
  await expect(host.getByText("$41.10", { exact: true })).toBeVisible();
  await expect(host.getByText("$65.50", { exact: true })).toBeHidden();
  await expect(host.getByRole("button", { name: "Buy 10 events" })).toBeVisible();
  await context.close();
});

test("a host buys 5 events at the price shown and uses one of them", async ({ browser }) => {
  const email = `buyer-${RUN}@example.com`;
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([addSession(email)]);
  const host = await context.newPage();
  await host.goto("/host/packs");
  await expect(host.locator(".quotes .quote:visible")).toContainText("$65.50 once");
  // Stands in for Stripe, which confirms the payment and sends the host back to this address.
  await host.route("**/host/packs", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const { events, tier } = Object.fromEntries(new URLSearchParams(route.request().postData() ?? ""));
    const session = { id: `cs_bought_${RUN}`, amount_total: 6550, currency: "usd", payment_status: "paid", metadata: { kind: "sized_pack", host_email: email, events, plan: tier } };
    expect(await sendStripeEvent({ type: "checkout.session.completed", data: { object: session } })).toBe(204);
    return route.fulfill({ status: 303, headers: { location: `/host/packs?bought=cs_bought_${RUN}` } });
  });
  await host.getByRole("button", { name: "Buy 5 events" }).click();
  await expect(host.locator("#pack-done")).toHaveText("Thanks, your payment went through. Your 5 events are ready to use.");
  await expect(host.locator("#pack-left li")).toHaveText(["5 of 5 prepaid events left for over 50 guests"]);

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Bought party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  await host.getByRole("button", { name: "Use 1 of your 5 prepaid events" }).click();
  await expect(host.locator("#payment-done")).toHaveText("You used a prepaid event. Your event now has room for over 50 guests.");
  await expect(host.getByRole("heading", { name: "Paid plan" })).toBeVisible();
  await host.goto("/host/packs");
  await expect(host.locator("#pack-left li")).toHaveText(["4 of 5 prepaid events left for over 50 guests"]);
  await context.close();
});

test("a host with two sizes of prepaid events spends the one that matches the size they choose", async ({ browser }) => {
  const email = `sizes-${RUN}@example.com`;
  const buy = (events: number, plan: string, amount: number) => ({
    type: "checkout.session.completed",
    data: { object: { id: `cs_${plan}_${RUN}`, amount_total: amount, currency: "usd", payment_status: "paid", metadata: { kind: "sized_pack", host_email: email, events: String(events), plan } } },
  });
  expect(await sendStripeEvent(buy(3, "guests_500", 4827))).toBe(204);
  expect(await sendStripeEvent(buy(10, "guests_25", 1360))).toBe(204);
  expect(await sendStripeEvent(buy(11, "guests_50", 99999))).toBe(500);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([addSession(email)]);
  const host = await context.newPage();
  await host.goto("/host");
  const left = "13 prepaid events left: 10 for up to 25 guests, 3 for over 50 guests";
  await host.getByRole("link", { name: left }).click();
  await expect(host.locator("#pack-left li")).toHaveText(["10 of 10 prepaid events left for up to 25 guests", "3 of 3 prepaid events left for over 50 guests"]);
  await expect(host.getByRole("button", { name: "Refund 10 events for up to 25 guests" })).toBeVisible();

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Sizes ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.getByText(`You have ${left}.`)).toBeVisible();
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  await expect(host.getByRole("button", { name: /^Over 50 guests/ })).toContainText("Use 1 of 3");
  await host.getByRole("button", { name: /^Over 50 guests/ }).click();
  await expect(host.locator("#payment-done")).toHaveText("You used a prepaid event. Your event now has room for over 50 guests.");
  await host.goto("/host/packs");
  await expect(host.locator("#pack-left li").nth(1)).toHaveText("2 of 3 prepaid events left for over 50 guests");
  await context.close();
});
