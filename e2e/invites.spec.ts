import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");

function sql(command: string): string {
  return runSql(command);
}

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  sql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

test("an invite-only event opens only through a guest's personal link", async ({ browser, page }) => {
  const name = `Invite party ${RUN}`;
  const host = await signedInHost(browser, `invite-host-${RUN}@example.com`);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const eventPath = new URL(link).pathname;
  const eventId = new URL(host.url()).pathname.split("/").pop();
  // Invite-only comes with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${eventId}`);
  await host.reload();

  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Who can join/ }).click();
  await host.getByRole("switch", { name: "Invite-only" }).check();
  await expect(host.getByLabel("Invite a guest")).toBeVisible();

  await page.goto(eventPath);
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name })).toHaveCount(0);

  const inviteToken = randomBytes(16).toString("hex");
  sql(`INSERT INTO invites (event_id, email, token, created_at) VALUES (${eventId}, 'guest-${RUN}@example.com', '${inviteToken}', ${Date.now()})`);
  await page.goto(`/i/${inviteToken}`);
  await joinAs(page, "Cleo");
  await expect(page.getByRole("heading", { name })).toBeVisible();

  await host.reload();
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Who can join/ }).click();
  await expect(host.getByText(`guest-${RUN}@example.com`)).toBeVisible();
  await host.getByRole("button", { name: `Remove guest-${RUN}@example.com` }).click();
  await expect(host.getByText(`guest-${RUN}@example.com`)).toHaveCount(0);
  expect((await page.goto(`/i/${inviteToken}`))?.status()).toBe(404);
});

test("a visitor who opens the slideshow or album of an invite-only event is asked for their email", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  sql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, invite_only) VALUES ('invite-doors-${RUN}@example.com', 'Quiet party ${RUN}', date('now'), '${token}', ${Date.now()}, ${Date.now() + 86_400_000}, 'guests_25', 1)`);
  for (const path of ["slideshow", "album"]) {
    await page.goto(`/e/${token}/${path}`);
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.getByText(`Quiet party ${RUN}`)).toHaveCount(0);
  }
  await page.getByLabel("Email", { exact: true }).fill("stranger@example.com");
  await page.getByRole("button", { name: "Email me my link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByRole("button", { name: "Use a different email" }).click();
  await expect(page.getByLabel("Email", { exact: true })).toBeEmpty();
});

test("the share card and slideshow sheet say who gets in as soon as a save on the page changes it", async ({ browser }) => {
  const email = `invite-notes-${RUN}@example.com`;
  const host = await signedInHost(browser, email);
  const token = randomBytes(16).toString("hex");
  sql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES ('${email}', 'Notes party ${RUN}', date('now'), '${token}', ${Date.now()}, ${Date.now() + 86_400_000}, 'guests_25')`);
  await host.goto("/host");
  await host.getByRole("link", { name: `Manage Notes party ${RUN}` }).click();
  const invitedOnly = host.getByText("Only guests you’ve invited can get in");
  await expect(host.locator("#share")).toBeVisible();
  await expect(invitedOnly).toHaveCount(0);

  sql(`UPDATE events SET invite_only = 1 WHERE share_token = '${token}'`);
  await host.evaluate(async () => {
    const saved = await (await fetch(location.href)).text();
    document.dispatchEvent(new CustomEvent("page-saved", { detail: new DOMParser().parseFromString(saved, "text/html") }));
  });
  await expect(invitedOnly).toBeVisible();
  await host.getByRole("button", { name: "Invite a guest" }).click();
  const whoCanJoin = host.getByRole("dialog", { name: "Who can join" });
  await expect(whoCanJoin).toBeVisible();
  await whoCanJoin.getByRole("button", { name: "Close" }).click();
  await host.getByRole("button", { name: "Slideshow", exact: true }).click();
  await expect(host.getByText("This event is invite-only, so that link opens only for invited guests.")).toBeVisible();
});

test("a host pastes a list of addresses, and each guest gets their own row", async ({ browser }) => {
  const email = `invite-paste-${RUN}@example.com`;
  const host = await signedInHost(browser, email);
  const token = randomBytes(16).toString("hex");
  sql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, invite_only) VALUES ('${email}', 'Pasted party ${RUN}', date('now'), '${token}', ${Date.now()}, ${Date.now() + 86_400_000}, 'guests_25', 1)`);
  const id = JSON.parse(sql(`SELECT id FROM events WHERE share_token = '${token}'`))[0].results[0].id;
  await host.goto(`/host/events/${id}/settings`);
  await host.getByRole("button", { name: /^Who can join/ }).click();
  const whoCanJoin = host.getByRole("dialog", { name: "Who can join" });

  const guests = ["ann", "bo", "cy"].map((name) => `${name}-${RUN}@example.com`);
  await whoCanJoin.getByLabel("Invite a guest").fill([...guests, "not an address"].join("\n"));
  await whoCanJoin.getByRole("button", { name: "Send invitation" }).click();
  await expect(host.locator("#toast")).toContainText("Invited 3 guests. Skipped, not email addresses: not, an, address.");
  for (const guest of guests) {
    await expect(whoCanJoin.getByText(guest, { exact: true })).toBeVisible();
    await expect(whoCanJoin.getByRole("button", { name: `Resend the invitation to ${guest}` })).toBeVisible();
    await expect(whoCanJoin.getByRole("button", { name: `Remove ${guest}` })).toBeVisible();
  }
  const tokens = JSON.parse(sql(`SELECT COUNT(DISTINCT token) AS n FROM invites WHERE event_id = ${id}`))[0].results[0].n;
  expect(tokens).toBe(3);
});

test("a host is told when the guest list is full, and can send an invitation again", async ({ browser }) => {
  test.setTimeout(90_000);
  const email = `invite-limits-${RUN}@example.com`;
  const host = await signedInHost(browser, email);
  const token = randomBytes(16).toString("hex");
  sql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, invite_only) VALUES ('${email}', 'Full party ${RUN}', date('now'), '${token}', ${Date.now()}, ${Date.now() + 86_400_000}, 'guests_25', 1)`);
  const invited = Array.from({ length: 25 }, (_, i) => `((SELECT id FROM events WHERE share_token = '${token}'), 'full-${i}-${RUN}@example.com', '${randomBytes(16).toString("hex")}', ${Date.now() + i})`);
  sql(`INSERT INTO invites (event_id, email, token, created_at) VALUES ${invited.join(", ")}`);
  const id = JSON.parse(sql(`SELECT id FROM events WHERE share_token = '${token}'`))[0].results[0].id;
  await host.goto(`/host/events/${id}/settings`);
  await host.getByRole("button", { name: /^Who can join/ }).click();
  const whoCanJoin = host.getByRole("dialog", { name: "Who can join" });

  await whoCanJoin.getByLabel("Invite a guest").fill(`one-more-${RUN}@example.com`);
  await whoCanJoin.getByRole("button", { name: "Send invitation" }).click();
  await expect(host.getByText("This event can have 25 invited guests. Remove one to invite someone else.")).toBeVisible();

  const sendsTo = (address: string) => JSON.parse(sql(`SELECT COUNT(*) AS n FROM invite_sends WHERE email = '${address}'`))[0].results[0].n;
  // Reading the database while the resend is still writing can make that write fail as busy.
  const resent = host.waitForResponse((res) => res.request().method() === "POST" && new URL(res.url()).pathname.endsWith("/invites/resend"));
  await whoCanJoin.getByRole("button", { name: `Resend the invitation to full-0-${RUN}@example.com` }).click();
  await resent;
  await expect.poll(() => sendsTo(`full-0-${RUN}@example.com`)).toBe(1);
  expect(sendsTo(`one-more-${RUN}@example.com`)).toBe(0);
});
