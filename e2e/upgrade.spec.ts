import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { hostEvent } from "./host-event";
import { sendStripeEvent } from "./stripe";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("the host of a free event sees the Upgrade button and every paid tier", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'upgrade-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Upgrade party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  const sheet = host.locator("#upgrade-sheet");
  await expect(sheet).toBeHidden();
  await expect(host.getByRole("heading", { name: "Free plan" })).toBeVisible();
  await expect(host.locator(".upgrade-card .count")).toHaveText("0 of 10 guests");
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  await expect(sheet).toBeVisible();
  const tiers = sheet.locator("button.tier");
  await expect(tiers).toHaveText([/Up to 25 guests\s*\$2\.49/, /Up to 50 guests\s*\$7\.49/, /Over 50 guests\s*\$22\.99/]);
  await expect(tiers.locator(".photos")).toHaveText(["2,500 photos", "5,000 photos", "The most room for photos"]);
  await expect(sheet).not.toContainText(/(100|250|500) guests|50,000/);
  const [title, photos] = [await tiers.first().locator(".title").boundingBox(), await tiers.first().locator(".photos").boundingBox()];
  expect(photos!.y).toBeGreaterThan(title!.y);
  expect(photos!.x).toBe(title!.x);
  for (const tier of await tiers.all()) expect((await tier.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test("the link in the limit emails signs the host in and opens the tier list, and shows a stranger nothing", async ({ browser }) => {
  const email = `upgrade-link-${RUN}@example.com`;
  const name = `Email upgrade party ${RUN}`;
  const shareToken = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES ('${email}', '${name}', '2027-01-15', '${shareToken}', ${Date.now()}, ${Date.now() + 90 * 86400_000}, 'free')`,
  );
  const id = runSql(`SELECT id FROM events WHERE share_token = '${shareToken}'`).match(/"id":\s*(\d+)/)![1];
  const upgradePath = `/host/events/${id}/upgrade`;

  const stranger = await browser.newPage({ viewport: VIEWPORT });
  await stranger.goto(upgradePath);
  await expect(stranger).toHaveURL(/\/login\?next=/);
  await expect(stranger.getByText("Sign in to upgrade your event.")).toBeVisible();
  await expect(stranger.locator("body")).not.toContainText(name);
  await stranger.close();

  const loginToken = randomBytes(32).toString("hex");
  const loginHash = createHash("sha256").update(loginToken).digest("hex");
  runSql(`INSERT INTO login_tokens (token_hash, email, expires_at, code) VALUES ('${loginHash}', '${email}', ${Date.now() + 600_000}, '000000')`);
  const host = await browser.newPage({ viewport: VIEWPORT });
  await host.goto(`/login/verify?token=${loginToken}&next=${encodeURIComponent(upgradePath)}`);
  await host.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(host).toHaveURL(new RegExp(`/host/events/${id}$`));
  const sheet = host.locator("#upgrade-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("button.tier")).toHaveCount(3);
  await expect(sheet.locator("button.tier").first()).toHaveText(/Up to 25 guests\s*\$2\.49/);
  await host.close();
});

test("the hosts of a 25-guest and a 50-guest event see only bigger tiers, priced at the difference", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'upgrade-paid-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Paid upgrade party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  const id = new URL(host.url()).pathname.split("/").pop();
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${id}`);
  await host.reload();

  await expect(host.getByRole("heading", { name: "Paid plan" })).toBeVisible();
  await expect(host.getByRole("button", { name: /^Upgrade/ })).toHaveCount(0);
  await host.getByRole("button", { name: /^Add more guests/ }).click();
  const sheet = host.locator("#upgrade-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Add more guests" })).toBeVisible();
  await expect(sheet.locator("button.tier")).toHaveText([/Up to 50 guests\s*\$5\.00/, /Over 50 guests\s*\$20\.50/]);
  await expect(sheet.locator("button.tier .photos")).toHaveText(["5,000 photos", "The most room for photos"]);
  await expect(sheet.locator(".note")).toContainText("more guests and more photos");

  runSql(`UPDATE events SET plan = 'guests_50' WHERE id = ${id}`);
  await host.goto(`/host/events/${id}`);
  await host.getByRole("button", { name: /^Add more guests/ }).click();
  await expect(sheet.locator("button.tier")).toHaveText([/Over 50 guests\s*\$15\.50/]);
  await context.close();
});

test.describe("without the service worker, which would send the payment past the stand-in for Stripe", () => {
  test.use({ serviceWorkers: "block" });

  test("a host pays for over 50 guests, and the event page shows it as paid", async ({ browser }) => {
    const { host, id } = await hostEvent(browser, { name: "Big party", settings: "plan = 'free'" });
    await host.goto(`/host/events/${id}`);
    await host.getByRole("button", { name: /^Upgrade/ }).click();
    let posted: string | null = null;
    // Stands in for Stripe, which confirms the payment and sends the host back to this address.
    await host.route(`**/host/events/${id}/upgrade`, async (route) => {
      posted = route.request().postData();
      const session = { id: `cs_big_${RUN}`, amount_total: 2299, currency: "usd", payment_status: "paid", payment_intent: `pi_big_${RUN}`, metadata: { event_id: String(id), plan: "guests_500" } };
      expect(await sendStripeEvent({ type: "checkout.session.completed", data: { object: session } })).toBe(204);
      await route.fulfill({ status: 303, headers: { location: `/host/events/${id}?checkout=done&tier=guests_500` } });
    });
    await host.locator("#upgrade-sheet").getByRole("button", { name: /^Over 50 guests/ }).click();

    await expect(host.locator("#payment-done")).toHaveText("Thanks, your payment went through. Your event now has room for over 50 guests.");
    expect(Object.fromEntries(new URLSearchParams(posted ?? ""))).toEqual({ currency: "usd", tier: "guests_500" });
    await expect(host.getByRole("heading", { name: "Paid plan" })).toBeVisible();
    await expect(host.getByText("Paid · 0 guests", { exact: true })).toBeVisible();
    await expect(host.locator(".upgrade-card").getByRole("button")).toHaveCount(0);
    await expect(host.locator("#upgrade-sheet")).toHaveCount(0);
  });
});

for (const plan of ["guests_100", "guests_250"]) {
  test(`an event that bought ${plan}, no longer sold, is paid with nothing to upgrade to`, async ({ browser }) => {
    const { host, id } = await hostEvent(browser, { name: "Old plan", settings: `plan = '${plan}'` });
    await host.goto("/host");
    await expect(host.locator(".row-wrap .tags small").first()).toHaveText("Over 50 guests");
    await expect(host.locator(".row-wrap").getByRole("link", { name: /^Upgrade/ })).toHaveCount(0);

    await host.goto(`/host/events/${id}/upgrade`);
    await expect(host.getByRole("heading", { name: "Paid plan" })).toBeVisible();
    await expect(host.getByText("Paid · 0 guests", { exact: true })).toBeVisible();
    await expect(host.locator(".upgrade-card")).toContainText("this is the biggest plan");
    await expect(host.getByRole("button", { name: /^(Upgrade|Add more guests)/ })).toHaveCount(0);
    await expect(host.locator("#upgrade-sheet")).toHaveCount(0);
  });
}

test("the plan card's row of guest marks fits a small phone and a wide screen, on every plan", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Marks", viewport: { width: 320, height: 640 } });
  runSql(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 400) INSERT INTO event_guests (event_id, guest_id, counted_at) SELECT ${id}, 'guest-' || n, n FROM seq`);
  for (const [plan, marks] of [["free", 10], ["guests_25", 25], ["guests_50", 50]] as const) {
    runSql(`UPDATE events SET plan = '${plan}' WHERE id = ${id}`);
    for (const width of [320, 1280]) {
      await host.setViewportSize({ width, height: 640 });
      await host.goto(`/host/events/${id}`);
      const card = host.locator(".upgrade-card");
      const ticks = card.locator(".ticks i");
      await expect(ticks).toHaveCount(marks);
      const label = `${plan} at ${width}px`;
      const cardBox = (await card.boundingBox())!;
      const last = (await ticks.last().boundingBox())!;
      expect(last.width, label).toBeGreaterThanOrEqual(1.5);
      expect(last.x + last.width, label).toBeLessThanOrEqual(cardBox.x + cardBox.width - 20);
      expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label).toBe(true);
    }
  }
  await expect(host.locator(".upgrade-card").getByRole("button", { name: /^Add more guests/ })).toBeVisible();
});

test("the biggest plan, which holds nobody's photos, shows no guest limit or marks past 400 guests", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "No limit" });
  runSql(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 501) INSERT INTO event_guests (event_id, guest_id, counted_at) SELECT ${id}, 'guest-' || n, n FROM seq`);
  for (const plan of ["guests_250", "guests_500"]) {
    runSql(`UPDATE events SET plan = '${plan}' WHERE id = ${id}`);
    await host.goto(`/host/events/${id}`);
    const card = host.locator(".upgrade-card");
    await expect(card.locator(".count")).toHaveText("501 guests");
    await expect(card.locator(".ticks i")).toHaveCount(0);
    await expect(card).toContainText("this is the biggest plan");
    await expect(card).not.toContainText("held");
    await expect(card.getByRole("button")).toHaveCount(0);
  }
});
