import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("guest name prompt focuses the name field and shows the button without scrolling", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'auth-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Auth party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await page.getByRole("button", { name: "Add photos" }).click();
  const sheet = page.locator("#name-sheet");
  await expect(sheet.getByLabel("Your name")).toBeFocused();
  await expect(sheet.getByRole("button", { name: "Choose photos" })).toBeInViewport({ ratio: 1 });
});

test("the sign-in pop-up offers Send again after a 30 second countdown", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  let sent = 0;
  await page.route("**/login", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent += 1;
    return route.fulfill({ status: 200, json: { ok: true, message: "We sent you a sign-in link." } });
  });
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await sheet.getByLabel("Email", { exact: true }).fill(`resend-${RUN}@example.com`);
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();

  await expect(sheet.getByText(`We sent a link to resend-${RUN}@example.com`)).toBeVisible();
  const resend = sheet.locator("#signin-resend");
  await expect(resend).toBeDisabled();
  await expect(resend).toHaveText("Send again in 30s");
  await page.clock.runFor(10_000);
  await expect(resend).toHaveText("Send again in 20s");
  await page.clock.runFor(20_000);
  await expect(resend).toBeEnabled();
  await expect(resend).toHaveText("Send again");

  await resend.click();
  await expect.poll(() => sent).toBe(2);
  await expect(resend).toBeDisabled();
});

test("the sign-in pop-up signs in with the code from the email", async ({ page }) => {
  const email = `code-${RUN}@example.com`;
  await page.route("**/login", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({ status: 200, json: { ok: true, message: "We sent you a sign-in link." } });
  });
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await sheet.getByLabel("Email", { exact: true }).fill(email);
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();

  runSql(`INSERT INTO login_tokens (token_hash, email, expires_at, code) VALUES ('code-${RUN}', '${email}', ${Date.now() + 600_000}, '123456')`);
  const codeField = sheet.getByLabel("Or type the 6-digit code from the email");
  await codeField.fill("000000");
  await sheet.getByRole("button", { name: "Sign in with code" }).click();
  await expect(sheet.getByRole("alert").filter({ hasText: "didn’t work" })).toBeVisible();

  await codeField.fill("123456");
  await sheet.getByRole("button", { name: "Sign in with code" }).click();
  await expect(page).toHaveURL(/\/host\/new$/);
});

test("the sign-in pop-up says why it asks for an email", async ({ page }) => {
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await expect(sheet.getByText("We’ll email you a link to sign in. No password, no newsletter.")).toBeVisible();
});
