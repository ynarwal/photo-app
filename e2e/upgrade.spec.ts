import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { hostEvent } from "./host-event";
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
  await expect(tiers).toHaveText([/Up to 25 guests\s*\$2\.49/, /Up to 50 guests\s*\$7\.49/, /Up to 100 guests\s*\$17\.49/, /Up to 250 guests\s*\$44\.99/, /Up to 500 guests\s*\$69\.99/]);
  await expect(tiers.locator(".photos")).toHaveText(["2,500 photos", "5,000 photos", "10,000 photos", "25,000 photos", "50,000 photos"]);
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
  await expect(sheet.locator("button.tier")).toHaveCount(5);
  await expect(sheet.locator("button.tier").first()).toHaveText(/Up to 25 guests\s*\$2\.49/);
  await host.close();
});

test("the host of a 25-guest event sees only bigger tiers, priced at the difference", async ({ browser }) => {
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
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${new URL(host.url()).pathname.split("/").pop()}`);
  await host.reload();

  await expect(host.getByRole("heading", { name: "Paid plan" })).toBeVisible();
  await expect(host.getByRole("button", { name: /^Upgrade/ })).toHaveCount(0);
  await host.getByRole("button", { name: /^Add more guests/ }).click();
  const sheet = host.locator("#upgrade-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Add more guests" })).toBeVisible();
  await expect(sheet.locator("button.tier")).toHaveText([/Up to 50 guests\s*\$5\.00/, /Up to 100 guests\s*\$15\.00/, /Up to 250 guests\s*\$42\.50/, /Up to 500 guests\s*\$67\.50/]);
  await expect(sheet.locator("button.tier .photos")).toHaveText(["5,000 photos", "10,000 photos", "25,000 photos", "50,000 photos"]);
  await expect(sheet.locator(".note")).toContainText("more guests and more photos");
  await context.close();
});

test("the plan card's row of guest marks fits a small phone and a wide screen, on every plan", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Marks", viewport: { width: 320, height: 640 } });
  runSql(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 250) INSERT INTO event_guests (event_id, guest_id, counted_at) SELECT ${id}, 'guest-' || n, n FROM seq`);
  for (const [plan, marks] of [["free", 10], ["guests_25", 25], ["guests_250", 50], ["guests_500", 50]] as const) {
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
  await expect(host.locator(".upgrade-card").getByRole("button")).toHaveCount(0);
});
