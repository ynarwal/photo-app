import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("a guest leaves a written note, everyone sees it and the host deletes it", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'guestbook-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Guestbook party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await expect(page.locator("#guestbook-tab-count")).toBeHidden();
  await page.locator("#guestbook-tab").click();
  await expect(page.locator("#guestbook")).toBeVisible();
  await expect(page.locator("#gb-empty")).toBeVisible();

  await page.getByRole("button", { name: "Leave a note" }).click();
  const nameSheet = page.locator("#name-sheet");
  await nameSheet.getByLabel("Your name").fill("Cleo");
  await nameSheet.getByRole("button", { name: "Save" }).click();
  const sheet = page.locator("#gb-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("For the hosts").fill("What a lovely day. Thank you!");
  await sheet.getByRole("button", { name: "Send note" }).click();
  await expect(sheet).toBeHidden();
  const note = page.locator("#gb-list li");
  await expect(note).toHaveCount(1);
  await expect(note).toContainText("Cleo");
  await expect(note).toContainText("What a lovely day. Thank you!");
  await expect(note.locator("time")).toBeVisible();
  await expect(note.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  await expect(page.locator("#guestbook-tab")).toHaveText(/Guestbook\s+1/);

  await page.reload();
  await expect(page.locator("#guestbook-tab")).toHaveText(/Guestbook\s+1/);
  await expect(page.locator("#guestbook")).toBeVisible();
  await expect(page.locator("#gb-list li")).toContainText("What a lovely day. Thank you!");

  await host.goto(`${path}#guestbook`);
  const hostNote = host.locator("#gb-list li");
  await expect(hostNote).toContainText("What a lovely day. Thank you!");
  await hostNote.getByRole("button", { name: "Delete message from Cleo" }).click();
  const confirm = host.locator("#gb-delete-sheet");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Delete message", exact: true }).click();
  await expect(host.locator("#gb-list li")).toHaveCount(0);
  await expect(host.locator("#gb-empty")).toBeVisible();
  await expect(host.locator("#guestbook-tab-count")).toBeHidden();

  await page.reload();
  await expect(page.locator("#gb-empty")).toBeVisible();
});

test("a note from another guest shows up in the count without a reload", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'guestbook-live-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Live guestbook ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  const shareToken = path.split("/").pop()!;

  await page.goto(path);
  await expect(page.locator("#guestbook-tab-count")).toBeHidden();

  runSql(
    `INSERT INTO guestbook (id, event_id, guest_name, body, created_at) SELECT 'live-${RUN}', id, 'Dana', 'Hello from another phone', ${Date.now()} FROM events WHERE share_token = '${shareToken}'`,
  );
  await expect(page.locator("#guestbook-tab")).toHaveText(/Guestbook\s+1/, { timeout: 30_000 });
});
