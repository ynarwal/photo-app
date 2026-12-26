import { createHash, createHmac, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { BASE_URL, runSql, STRIPE_WEBHOOK_SECRET } from "./worker";

const RUN = randomBytes(4).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("anyone can fill in a gift on a phone, and bad input is refused with the form kept", async ({ browser }) => {
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  await page.goto("/gift");
  await expect(page.getByRole("heading", { name: "Give them every photo from their day", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Give someone a photo event" })).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(3);
  await expect(page.getByRole("radio", { name: "Over 50 guests, $22.99" })).toBeChecked();
  for (const [size, price] of [["Up to 25 guests", "$2.49"], ["Up to 50 guests", "$7.49"], ["Over 50 guests", "$22.99"]]) {
    await page.getByRole("radio", { name: `${size}, ${price}` }).check();
    await expect(page.locator(".quote:visible")).toHaveText(`${price} once`);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole("radio", { name: /Up to 50 guests/ }).check();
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
  await expect(page.getByRole("radio", { name: /Up to 50 guests/ })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

async function openGift(page: Page) {
  await page.goto("/gift");
  await expect(page.getByRole("button", { name: "Open the present" })).toBeVisible();
  return page.locator(".present");
}

test("the wrapped present covers nothing around it", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 713 });
  await openGift(page);
  await page.getByRole("button", { name: "Menu" }).click({ position: { x: 4, y: 22 } });
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
});

test("the present shows the name, size and note as they are typed, and opens for the note", async ({ page }) => {
  const present = await openGift(page);
  const letter = present.locator(".letter");
  await expect(letter).toHaveText(/^A photo event for over 50 guests\s*$/, { useInnerText: true });
  await expect(letter).toHaveCSS("opacity", "0");
  await page.getByLabel("Your name").fill("Mum <b>and</b> Dad");
  await expect(present.locator(".tag")).toHaveText("From Mum <b>and</b> Dad");
  await page.getByRole("radio", { name: /Up to 25 guests/ }).check();
  await page.getByLabel("A note for them (optional)").fill("Have the best day");
  await expect(page.getByRole("button", { name: "Wrap the present again" })).toBeVisible();
  await expect(letter).toHaveCSS("opacity", "1");
  const size = "up to 25 guests";
  await expect(letter).toHaveText(new RegExp(`^Mum <b>and</b> Dad gave you a photo event for ${size}\\s+Have the best day$`), { useInnerText: true });
  await page.getByRole("button", { name: "Wrap the present again" }).click();
  await expect(letter).toHaveCSS("opacity", "0");
});

test("after payment the present opens on what was typed, and on nothing from the link", async ({ page }) => {
  const present = await openGift(page);
  await page.getByLabel("Their email").fill("someone@example.com");
  await page.getByLabel("Your name").fill("Aunt Jo");
  await page.getByLabel("A note for them (optional)").fill("Have the best day");
  // Stands in for Stripe, which sends the giver back to this address once they have paid.
  await page.route("**/gift", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 303, headers: { location: "/gift?sent=1" } }) : route.continue()));
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByRole("heading", { name: "Your gift is on its way", level: 1 })).toBeVisible();
  await expect(page.locator("#gift-sent")).toContainText("As soon as Stripe confirms your payment, we email them");
  await expect(present.locator(".letter")).toHaveText(/Aunt Jo gave you a photo event for over 50 guests\s+Have the best day/, { useInnerText: true });
  await expect(present.locator(".letter")).toHaveCSS("opacity", "1");
  await expect(page.locator("main")).not.toContainText("someone@example.com");
  await page.getByRole("link", { name: "Give another event" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("");

  const stranger = await page.context().browser()!.newPage();
  await stranger.goto(`${BASE_URL}/gift?sent=Someone+else`);
  await expect(stranger.locator(".letter")).toHaveText(/^\s*A photo event, from you\s*$/);
  await expect(stranger.locator("main")).not.toContainText("Someone else");
  await stranger.close();
});

test("a gift whose payment page can't open goes back to a form with the giver's words", async ({ page }) => {
  await openGift(page);
  await page.getByRole("radio", { name: /Up to 25 guests/ }).check();
  await page.getByLabel("Their email").fill("someone@example.com");
  await page.getByLabel("Your name").fill("Aunt Jo");
  await page.getByLabel("A note for them (optional)").fill("Have the best day");
  // The form's script loads after the page, and only it keeps the draft on submit.
  await expect(page.locator(".giving .tag")).toHaveText("From Aunt Jo");
  // Stands in for the server's page when Stripe doesn't answer.
  const cantOpen = '<!doctype html><h1>We couldn’t open the payment page</h1><a href="/gift">Back to the gift</a>';
  await page.route("**/gift", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 502, contentType: "text/html; charset=utf-8", body: cantOpen }) : route.continue()));
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await page.getByRole("link", { name: "Back to the gift" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Aunt Jo");
  await expect(page.getByLabel("A note for them (optional)")).toHaveValue("Have the best day");
  await expect(page.getByRole("radio", { name: /Up to 25 guests/ })).toBeChecked();
  await expect(page.locator(".giving .tag")).toHaveText("From Aunt Jo");
});

test("the gift page fits a small phone, a phone on its side and a computer", async ({ page }) => {
  for (const [width, height] of [[320, 640], [740, 360], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    for (const path of ["/gift", "/gift?sent"]) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${width}px`).toBe(true);
      expect((await page.locator(".present").boundingBox())!.height, `${path} at ${width}px`).toBeLessThanOrEqual(height);
    }
  }
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("the present stands open, and the size and price still follow the box picked", async ({ page }) => {
    await page.goto("/gift");
    await expect(page.locator(".letter")).toHaveCSS("opacity", "1");
    await expect(page.getByRole("button", { name: "Open the present" })).toBeHidden();
    await page.getByRole("radio", { name: /Up to 50 guests/ }).check();
    await expect(page.locator(".letter")).toHaveText(/A photo event for up to 50 guests/, { useInnerText: true });
    await expect(page.locator(".quote:visible")).toHaveText("$7.49 once");
  });
});

test("a signed gift webhook gives the recipient an event they use from the upgrade sheet", async ({ browser }) => {
  const email = `gift-${RUN}@example.com`;
  const body = JSON.stringify({
    type: "checkout.session.completed",
    data: { object: { id: `cs_gift_${RUN}`, amount_total: 2299, payment_status: "paid", metadata: { kind: "gift", plan: "guests_500", recipient_email: email, from_name: "Aunt Jo" } } },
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
  await expect(host.getByText("Aunt Jo gave you an event for over 50 guests. Create an event, then use it from the event’s upgrade card.")).toBeVisible();
  await expect(host.getByText(/prepaid events? left/)).toHaveCount(0);

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Gift party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  const use = host.getByRole("button", { name: "Use your gifted event for over 50 guests" });
  expect((await use.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await use.click();
  await expect(host.locator("#payment-done")).toHaveText("You used your gifted event. Enjoy it! Your event now has room for over 50 guests.");
  await expect(host.getByText("Paid · 0 guests", { exact: true })).toBeVisible();
  await host.goto("/host");
  await expect(host.getByText(/gave you an event/)).toHaveCount(0);
  await context.close();
});
