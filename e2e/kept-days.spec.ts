import { randomBytes } from "node:crypto";
import { hostEvent, signedInPage } from "./host-event";
import { goToHostPage } from "./host-pages";
import { expect, test, type Page } from "./test";
import { runSql } from "./worker";

const DAY = 86_400_000;
const TODAY = new Date().toISOString().slice(0, 10);

const newEmail = () => `kept-${randomBytes(4).toString("hex")}@example.com`;
const daysLeft = (host: Page) => host.locator(".appbar .dateline");

async function createEvent(host: Page, name: string): Promise<number> {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  return Number(new URL(host.url()).pathname.split("/").pop());
}

test("a new free event is kept for 30 days, and its host is pointed to upgrading, not extending", async ({ browser }) => {
  const host = await signedInPage(browser, newEmail());
  const id = await createEvent(host, "Free party");
  await expect(daysLeft(host)).toContainText(/(29|30) days left/);

  await goToHostPage(host, "Settings");
  await expect(host.getByRole("button", { name: /^Extend/ })).toHaveCount(0);
  await host.getByRole("button", { name: /^Keep photos longer/ }).click();
  await expect(host.locator("#upgrade-sheet")).toBeVisible();
  await expect(host.locator("#upgrade-sheet")).toContainText("photos kept for 90 days after the event");

  runSql(`UPDATE events SET expires_at = ${Date.now() + 5 * DAY} WHERE id = ${id}`);
  await host.goto(`/host/events/${id}`);
  await host.getByRole("button", { name: "Upgrade to keep it longer" }).click();
  await expect(host.locator("#upgrade-sheet")).toBeVisible();
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("paying keeps an event for 90 days, and its host can extend it by 30 days once", async ({ browser }) => {
  const email = newEmail();
  runSql(`INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_${email}', 1, '${email}', 'guests_25', ${Date.now()})`);
  const host = await signedInPage(browser, email);
  await createEvent(host, "Paid party");
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  await host.getByRole("button", { name: "Use your last prepaid event" }).click();
  await expect(host.locator("#payment-done")).toBeVisible();
  await expect(daysLeft(host)).toContainText(/(89|90) days left/);

  await goToHostPage(host, "Settings");
  await expect(host.getByRole("button", { name: /^Keep photos longer/ })).toHaveCount(0);
  await host.getByRole("button", { name: /^Extend by 30 days/ }).click();
  await host.locator("#extend-sheet").getByRole("button", { name: "Extend by 30 days" }).click();
  await expect(daysLeft(host)).toContainText(/(119|120) days left/);
  await expect(host.getByRole("button", { name: /^Extend/ })).toHaveCount(0);
});

test("an event paid for when that bought a year keeps its year until its date changes", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Year party", settings: `event_date = date('now', '+20 days'), expires_at = ${Date.now() + 365 * DAY}` });
  await host.goto(`/host/events/${id}`);
  await expect(daysLeft(host)).toContainText(/(364|365) days left/);

  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Name and date/ }).click();
  await host.locator("#details-sheet").getByLabel("Date", { exact: true }).fill(TODAY);
  await host.locator("#details-sheet").getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText(/^Saved\. Photos are now kept until [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}( \d{4})?\.$/);
  await expect(daysLeft(host)).toContainText(/(89|90) days left/);
});
