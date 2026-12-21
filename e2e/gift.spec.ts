import { createHash, createHmac, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql, STRIPE_WEBHOOK_SECRET } from "./worker";

const RUN = randomBytes(4).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("anyone can fill in a gift on a phone, and bad input is refused with the form kept", async ({ browser }) => {
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  await page.goto("/gift");
  await expect(page.getByRole("heading", { name: "Give an event", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Give someone a photo event" })).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(5);
  await expect(page.locator("fieldset.mode label")).toHaveText([/Up to 25 guests\s*\$2\.49/, /Up to 50 guests\s*\$7\.49/, /Up to 100 guests\s*\$17\.49/, /Up to 250 guests\s*\$44\.99/, /Up to 500 guests\s*\$69\.99/]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole("radio", { name: /Up to 100 guests/ }).check();
  await page.getByLabel("Their email").fill("someone@localhost");
  await page.getByLabel("Your name").fill("Aunt Jo");
  await page.getByLabel("A note for them (optional)").fill("Have the best day");
  const submit = page.getByRole("button", { name: "Continue to payment" });
  expect((await submit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await submit.click();

  await expect(page.locator("#email-error")).toHaveText("Please enter their full email address, like name@example.com.");
  await expect(page.getByLabel("Their email")).toHaveValue("someone@localhost");
  await expect(page.getByLabel("Your name")).toHaveValue("Aunt Jo");
  await expect(page.getByLabel("A note for them (optional)")).toHaveValue("Have the best day");
  await expect(page.getByRole("radio", { name: /Up to 100 guests/ })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test("a signed gift webhook gives the recipient an event they use from the upgrade sheet", async ({ browser }) => {
  const email = `gift-${RUN}@example.com`;
  const body = JSON.stringify({
    type: "checkout.session.completed",
    data: { object: { id: `cs_gift_${RUN}`, amount_total: 1749, payment_status: "paid", metadata: { kind: "gift", plan: "guests_100", recipient_email: email, from_name: "Aunt Jo" } } },
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest("hex");
  const webhook = await fetch(`${BASE_URL}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${signature}` }, body });
  expect(webhook.status).toBe(500);
  expect(await webhook.text()).toBe("Gift email not sent");

  const token = randomBytes(32).toString("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");
  await expect(host.getByText("Aunt Jo gave you an event for up to 100 guests. Create an event, then use it from the event’s upgrade card.")).toBeVisible();
  await expect(host.getByText(/prepaid events? left/)).toHaveCount(0);

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Gift party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  const use = host.getByRole("button", { name: "Use your gifted event for up to 100 guests" });
  expect((await use.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await use.click();
  await expect(host.locator("#payment-done")).toHaveText("You used your gifted event. Enjoy it! Your event now has room for 100 guests.");
  await expect(host.getByText("Paid · 0 of 100 guests")).toBeVisible();
  await host.goto("/host");
  await expect(host.getByText(/gave you an event/)).toHaveCount(0);
  await context.close();
});
