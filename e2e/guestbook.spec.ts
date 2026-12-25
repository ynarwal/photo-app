import { createHash, randomBytes } from "node:crypto";
import { hostEvent } from "./host-event";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const REFRESH_MS = 15_000;

// The guestbook comes with a paid plan; new events start free.
function usePaidPlan(path: string) {
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${path.split("/").pop()}'`);
}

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
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  usePaidPlan(path);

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
  const words = sheet.getByLabel("For the hosts");
  await sheet.getByRole("button", { name: "Send note" }).click();
  await expect(words).toHaveAccessibleDescription(/Write a note first\./);

  await words.pressSequentially("Hi");
  await expect(sheet.locator("#gb-count")).toHaveText("2 / 1000");
  const readOut = sheet.locator("[aria-live], [role=status]").filter({ hasText: /./, visible: true });
  await expect(readOut).toHaveCount(0);
  await words.fill("x".repeat(975));
  await expect(readOut).toHaveText("About 30 letters left");

  await words.fill("What a lovely day. Thank you!");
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
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  const shareToken = path.split("/").pop()!;
  usePaidPlan(path);

  await page.clock.install();
  await page.goto(path);
  await expect(page.locator("#guestbook-tab-count")).toBeHidden();

  runSql(
    `INSERT INTO guestbook (id, event_id, guest_name, body, created_at) SELECT 'live-${RUN}', id, 'Dana', 'Hello from another phone', ${Date.now()} FROM events WHERE share_token = '${shareToken}'`,
  );
  await page.clock.fastForward(REFRESH_MS);
  await expect(page.locator("#guestbook-tab")).toHaveText(/Guestbook\s+1/, { timeout: 30_000 });
});

test("a guest sets the voice note speed and it is remembered", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'guestbook-speed-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Speed guestbook ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  const shareToken = path.split("/").pop()!;
  usePaidPlan(path);
  runSql(
    `INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at) SELECT 'speed-${RUN}', id, 'Eli', 'audio/webm', 30, ${Date.now()} FROM events WHERE share_token = '${shareToken}'`,
  );

  await page.goto(`${path}#guestbook`);
  const audio = page.locator("#gb-list audio");
  const speed = page.locator("#gb-list button.speed");
  const rate = () => audio.evaluate((el) => (el as HTMLAudioElement).playbackRate);
  await expect(speed).toHaveText("1x");
  await expect.poll(rate).toBe(1);
  await speed.click();
  await expect(speed).toHaveText("1.5x");
  await expect.poll(rate).toBe(1.5);
  await speed.click();
  await expect(speed).toHaveText("2x");
  await expect.poll(rate).toBe(2);

  await page.reload();
  await expect(speed).toHaveText("2x");
  await expect.poll(rate).toBe(2);
});

test("an empty guestbook asks only for a note, and the invitation to create an event returns with the first one", async ({ browser, page }) => {
  const { id, path } = await hostEvent(browser, { name: "First note", photos: 1 });
  await page.goto(path);
  const invitation = page.locator("#create-event");
  await expect(invitation).toBeVisible();
  await page.locator("#guestbook-tab").click();
  await expect(page.locator("#gb-empty")).toBeVisible();
  await expect(invitation).toBeHidden();

  runSql(`INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES ('first-${RUN}', ${id}, 'Dana', 'Lovely day', ${Date.now()})`);
  await page.reload();
  await expect(page.locator("#gb-list li")).toHaveCount(1);
  await expect(page.locator('#tabs .tab[aria-pressed="true"]')).toHaveText(/Guestbook/);
  await expect(invitation).toBeVisible();
});

test("a link to the guestbook presses only its tab for a guest who sorted the photos before", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: "One tab", photos: 2 });
  await page.goto(path);
  await page.evaluate((token) => localStorage.setItem(`view-${token}`, JSON.stringify({ sort: "oldest", by: "" })), path.replace("/e/", ""));
  const sortedPhotos = page.waitForResponse((res) => res.url().includes("sort=oldest"));
  await page.goto("about:blank");
  await page.goto(`${path}#guestbook`);
  await (await sortedPhotos).finished();
  await expect(page.locator("body")).not.toHaveClass(/switching/);
  await expect(page.locator('#tabs .tab[aria-pressed="true"]')).toHaveText(/Guestbook/);
});

test("a guest who has left many notes in the last hour is told to add more shortly, and the note isn't saved", async ({ browser, page }) => {
  const { id, path } = await hostEvent(browser, { name: "Busy guestbook" });
  const token = path.replace("/e/", "");
  await page.goto(`${path}#guestbook`);
  const cookie = (await page.context().cookies()).find((c) => c.name === `guest_id_${token}`);
  const guestId = cookie!.value.split(".")[0];
  runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20)
    INSERT INTO guestbook (id, event_id, guest_name, body, created_at, guest_id)
    SELECT 'busy-${RUN}-' || i, ${id}, 'Cleo', 'Note ' || i, ${Date.now()}, '${guestId}' FROM n`);
  await page.reload();
  await expect(page.locator("#gb-list li")).toHaveCount(20);

  await page.getByRole("button", { name: "Leave a note" }).click();
  const nameSheet = page.locator("#name-sheet");
  await nameSheet.getByLabel("Your name").fill("Cleo");
  await nameSheet.getByRole("button", { name: "Save" }).click();
  const sheet = page.locator("#gb-sheet");
  const words = sheet.getByLabel("For the hosts");
  await words.fill("One too many");
  await sheet.getByRole("button", { name: "Send note" }).click();
  await expect(words).toHaveAccessibleDescription(/You’ve left a lot of notes in the last hour\. You can add more shortly\./);
  await expect(page.locator("#gb-list li")).toHaveCount(20);
  const [saved] = JSON.parse(runSql(`SELECT COUNT(*) AS n FROM guestbook WHERE event_id = ${id} AND body = 'One too many'`)) as { results: { n: number }[] }[];
  expect(saved?.results[0]?.n).toBe(0);
});
