import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a pending photo is hidden from other guests until the host approves it", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'approve-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Approval party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const hostPage = host.url();
  const path = new URL(await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;
  // Approval comes with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${path.split("/").pop()}'`);
  await host.reload();
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Approve photos first/ }).click();
  await host.getByRole("switch", { name: "Approve photos before guests see them" }).check();
  await expect(host.getByRole("switch", { name: "Approve photos before guests see them" })).toBeChecked();
  await expect(host.getByRole("button", { name: /^Approve photos first/ })).toContainText("On");
  await host.keyboard.press("Escape");

  const cleo = await (await browser.newContext()).newPage();
  await cleo.goto(path);
  await joinAs(cleo, "Cleo");
  await cleo.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(cleo.locator("#grid figure")).toHaveCount(1);
  await expect(cleo.getByRole("img", { name: "Waiting for the host" })).toBeVisible();
  const photoId = await cleo.locator("#grid button.open").getAttribute("data-id");

  const dan = await (await browser.newContext()).newPage();
  await dan.goto(path);
  await joinAs(dan, "Dan");
  await expect(dan.locator("#grid figure")).toHaveCount(0);
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(404);
  expect((await dan.request.get(`${path}/photos/${photoId}/original`)).status()).toBe(404);

  await host.goto(hostPage);
  await expect(host.getByRole("heading", { name: "To review (1)" })).toBeVisible();
  await host.getByRole("button", { name: "Delete photo by Cleo" }).click();
  const confirm = host.locator("#review-delete-sheet");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  await expect(host.getByRole("heading", { name: "To review (1)" })).toBeVisible();
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(404);
  await host.getByRole("button", { name: "View photo by Cleo" }).click();
  const sheet = host.locator("#review-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("img", { name: "Photo by Cleo" })).toBeVisible();
  await sheet.getByRole("button", { name: "Approve" }).click();
  await expect(host.getByRole("heading", { name: /To review/ })).toHaveCount(0);

  await dan.reload();
  await expect(dan.locator("#grid figure")).toHaveCount(1);
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(200);
});

test("the host of a paid event turns the AI photo check on, and it stays on", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `ai-check-${RUN}@example.com`;
  const shareToken = randomBytes(16).toString("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('${email}', 'AI check party ${RUN}', '2027-01-15', '${shareToken}', ${Date.now()}, 'guests_25')`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");
  await host.getByRole("link", { name: `Manage AI check party ${RUN}` }).click();
  const row = host.getByRole("button", { name: /^Flag inappropriate photos/ });
  await goToHostPage(host, "Settings");
  await expect(row).toContainText("Off");
  await row.click();
  await host.getByRole("switch", { name: "Flag inappropriate photos" }).check();
  await expect(row).toContainText("On");
  await host.reload();
  await goToHostPage(host, "Settings");
  await expect(row).toContainText("On");
});

test("the host's event list shows how many photos are waiting", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `waiting-${RUN}@example.com`;
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`);
  const shareToken = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, approval_required) VALUES ('${email}', 'Waiting party ${RUN}', '2027-01-15', '${shareToken}', ${Date.now()}, 1)`);
  runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) SELECT '${randomUUID()}', id, 'Cleo', 'image/png', ${Date.now()}, 0 FROM events WHERE share_token = '${shareToken}'`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");
  await expect(host.locator(".row-wrap", { hasText: `Waiting party ${RUN}` }).locator("small.waiting")).toHaveText("1 waiting");
});

test("a free event shows approval, password, invite-only and reveal as part of a paid plan", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'free-controls-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Free controls ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  const path = new URL(await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;

  await goToHostPage(host, "Settings");
  await expect(host.locator("#paid-host-controls")).toContainText("Paid plan");
  for (const row of [/^Who can join/, /^When guests see photos/, /^Approve photos first/]) await expect(host.getByRole("button", { name: row })).toHaveCount(0);

  const guest = await browser.newPage();
  await guest.goto(path);
  await joinAs(guest, "Ivy");
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(guest.locator("button.open")).toHaveCount(1);
  const other = await browser.newPage();
  await other.goto(path);
  await joinAs(other, "Jo");
  await expect(other.locator("button.open")).toHaveCount(1);
});
