import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const DEVICE = "https://fcm.googleapis.com/fcm/send/e2e";

// The test browser can't reach a real push service, so the browser's push and the three routes are stood in for.
async function openSettings(page: Page): Promise<string[]> {
  const email = `push-${RUN}-${randomBytes(3).toString("hex")}@example.com`;
  const token = randomBytes(32).toString("hex");
  const shareToken = randomBytes(16).toString("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('${email}', 'Push party', '2099-01-01', '${shareToken}', ${Date.now()})`);
  await page.context().addCookies([{ name: "session", value: token, url: BASE_URL }]);
  await page.addInitScript((endpoint) => {
    const subscription = { endpoint, toJSON: () => ({ endpoint, keys: { p256dh: "key", auth: "secret" } }) };
    let current: typeof subscription | null = null;
    Object.defineProperty(Notification, "permission", { get: () => (current ? "granted" : "default") });
    Notification.requestPermission = async () => "granted";
    PushManager.prototype.getSubscription = async () => current as unknown as PushSubscription | null;
    PushManager.prototype.subscribe = async () => (current = subscription) as unknown as PushSubscription;
  }, DEVICE);
  const sent: string[] = [];
  await page.route(/\/host\/events\/\d+\/notifications(\/\w+)?$/, async (route) => {
    const path = new URL(route.request().url()).pathname.split("/notifications")[1]!;
    if (path === "/status") return route.fulfill({ json: { publicKey: "BAAA", isOn: false } });
    sent.push(`${path || "/on"} ${route.request().postDataJSON().endpoint}`);
    return route.fulfill({ status: 204 });
  });
  await page.goto("/host");
  await page.getByRole("link", { name: /Push party/ }).first().click();
  await page.waitForURL(/\/host\/events\/\d+$/);
  await goToHostPage(page, "Settings");
  return sent;
}

test("a host turns photo notifications on and off for this device", async ({ page }) => {
  const sent = await openSettings(page);
  const row = page.locator("#notifications-row");
  await expect(row.locator(".value")).toHaveText("Off");
  await row.click();
  const sheet = page.getByRole("dialog", { name: "Notify me about new photos" });
  await sheet.getByRole("button", { name: "Turn on" }).click();
  await expect(sheet.getByRole("button", { name: "Turn off" })).toBeVisible();
  await expect(row.locator(".value")).toHaveText("On");
  await sheet.getByRole("button", { name: "Turn off" }).click();
  await expect(sheet.getByRole("button", { name: "Turn on" })).toBeVisible();
  await expect(row.locator(".value")).toHaveText("Off");
  expect(sent).toEqual([`/on ${DEVICE}`, `/off ${DEVICE}`]);
});
