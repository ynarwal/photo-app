import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { goToHostPage } from "./host-pages";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const DEVICE = "https://fcm.googleapis.com/fcm/send/e2e";

// The test browser can't reach a real push service, so the browser's push and the three routes are stood in for.
async function standInForPush(page: Page): Promise<string[]> {
  await page.addInitScript((endpoint) => {
    const subscription = { endpoint, toJSON: () => ({ endpoint, keys: { p256dh: "key", auth: "secret" } }) };
    let current: typeof subscription | null = null;
    Object.defineProperty(Notification, "permission", { get: () => (current ? "granted" : "default") });
    Notification.requestPermission = async () => "granted";
    PushManager.prototype.getSubscription = async () => current as unknown as PushSubscription | null;
    PushManager.prototype.subscribe = async () => (current = subscription) as unknown as PushSubscription;
  }, DEVICE);
  const sent: string[] = [];
  await page.route(/\/notifications(\/\w+)?$/, async (route) => {
    const path = new URL(route.request().url()).pathname.split("/notifications")[1]!;
    if (path === "/status") return route.fulfill({ json: { publicKey: "BAAA", isOn: false } });
    sent.push(`${path || "/on"} ${route.request().postDataJSON().endpoint}`);
    return route.fulfill({ status: 204 });
  });
  return sent;
}

async function openSettings(page: Page): Promise<string[]> {
  const email = `push-${RUN}-${randomBytes(3).toString("hex")}@example.com`;
  const token = randomBytes(32).toString("hex");
  const shareToken = randomBytes(16).toString("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('${email}', 'Push party', '2099-01-01', '${shareToken}', ${Date.now()})`);
  await page.context().addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const sent = await standInForPush(page);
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
  await expect(sheet.getByRole("status")).toContainText("Notifications are on.");
  await expect(sheet.getByRole("button", { name: "Turn off" })).toHaveClass("secondary");
  await sheet.getByRole("button", { name: "Turn off" }).click();
  await expect(sheet.getByRole("button", { name: "Turn on" })).toBeVisible();
  await expect(row.locator(".value")).toHaveText("Off");
  expect(sent).toEqual([`/on ${DEVICE}`, `/off ${DEVICE}`]);
});

test("a guest turns photo notifications on and off under Your name", async ({ page }) => {
  const shareToken = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('guest-push-${RUN}@example.com', 'Push party', '2099-01-01', '${shareToken}', ${Date.now()})`);
  const sent = await standInForPush(page);
  await page.goto(`/e/${shareToken}`);
  await joinAs(page, "Dee");
  await page.reload();
  await page.locator("#me").click();
  const setting = page.locator("#me-sheet #notify-me");
  await expect(setting.getByRole("heading", { name: "Notify me about new photos" })).toBeVisible();
  await expect(setting).toContainText("At most one notification an hour");
  await setting.getByRole("button", { name: "Turn on" }).click();
  await expect(setting.getByRole("button", { name: "Turn off" })).toBeVisible();
  await expect(setting.getByRole("status")).toHaveText(/^Notifications are on\. .* when others add photos, .* one notification an hour\.$/);
  await setting.getByRole("button", { name: "Turn off" }).click();
  await expect(setting.getByRole("button", { name: "Turn on" })).toBeVisible();
  expect(sent).toEqual([`/on ${DEVICE}`, `/off ${DEVICE}`]);
});

test("a browser that refuses push says so to a host, without an error", async ({ page }) => {
  await openSettings(page);
  await page.addInitScript(() => {
    const refuse = async () => {
      throw new DOMException("Error retrieving push subscription.", "AbortError");
    };
    navigator.serviceWorker.getRegistration = async () => ({ pushManager: { getSubscription: refuse } }) as unknown as ServiceWorkerRegistration;
  });
  await page.reload();
  await page.locator("#notifications-row").click();
  await expect(page.locator("#notifications-note")).toContainText("This browser can’t show notifications");
});
