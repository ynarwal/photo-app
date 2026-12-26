import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 390, height: 740 };

test.use({ viewport: VIEWPORT });

async function createEvent(browser: import("@playwright/test").Browser, label: string) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${label}-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Invite ${label} ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const eventId = new URL(host.url()).pathname.split("/").pop()!;
  return { link, eventId };
}

test("a guest copies the event link from the menu and sees a short confirmation", async ({ browser }) => {
  const { link } = await createEvent(browser, "copy");
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.getByRole("button", { name: /^Change your name/ }).click();
  await page.getByRole("button", { name: "Invite someone" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await page.clock.fastForward(12_000);
  await expect(page.locator("#toast")).toBeHidden();
});

test("a guest of an invite-only event has no Invite someone option", async ({ browser }) => {
  const { eventId } = await createEvent(browser, "only");
  const inviteToken = randomBytes(16).toString("hex");
  runSql(`UPDATE events SET invite_only = 1 WHERE id = ${eventId}`);
  runSql(`INSERT INTO invites (event_id, email, token, created_at) VALUES (${eventId}, 'g-${RUN}@example.com', '${inviteToken}', ${Date.now()})`);
  const page = await (await browser.newContext({ viewport: VIEWPORT })).newPage();
  await page.goto(`/i/${inviteToken}`);
  await joinAs(page, "Cleo");
  await page.getByRole("button", { name: /^Change your name/ }).click();
  await expect(page.getByRole("heading", { name: "Your name" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Invite someone" })).toHaveCount(0);
});
