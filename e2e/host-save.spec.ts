import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { hostEvent } from "./host-event";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const APPROVAL = "Approve photos before guests see them";

test.use({ viewport: VIEWPORT });

// Approval and a password come with a paid plan; new events start free.
async function withPaidPlan(host: Page) {
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${new URL(host.url()).pathname.split("/").pop()}`);
  await host.reload();
}

test("saving a setting keeps the page, the scroll position and shows Saved", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'save-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.clock.install();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Save party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await withPaidPlan(host);
  await goToHostPage(host, "Look");
  await host.addStyleTag({ content: "main { min-height: 4000px; }" });

  let navigations = 0;
  host.on("framenavigated", () => navigations++);
  const markPage = () =>
    host.evaluate(() => {
      (window as unknown as { marker: string }).marker = "same-page";
    });
  await markPage();

  const welcomeRow = host.getByRole("button", { name: /^Welcome note/ });
  await welcomeRow.scrollIntoViewIfNeeded();
  await host.evaluate(() => window.scrollBy(0, 200));
  const before = await host.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await welcomeRow.click();
  const note = host.getByRole("textbox", { name: "Welcome note" });
  await note.fill("See you there");
  await host.locator(".welcome-form").getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast")).toHaveText("Saved");
  await expect(host.getByRole("button", { name: /^Welcome note/ })).toContainText("Added");
  await host.keyboard.press("Escape");

  expect(Math.abs((await host.evaluate(() => window.scrollY)) - before)).toBeLessThan(5);
  expect(navigations).toBe(0);
  expect(await host.evaluate(() => (window as unknown as { marker: string }).marker)).toBe("same-page");
  await expect(host).toHaveURL(/\/host\/events\/\d+\/guest-page$/);

  await host.clock.fastForward(12_000);
  await expect(host.locator("#toast")).toBeHidden();
  await goToHostPage(host, "Settings");
  navigations = 0;
  await markPage();
  const approvalRow = host.getByRole("button", { name: /^Approve photos first/ });
  await approvalRow.scrollIntoViewIfNeeded();
  const beforeSheet = await host.evaluate(() => window.scrollY);
  await approvalRow.click();
  await host.getByRole("switch", { name: APPROVAL }).click();
  await expect(host.locator("#toast")).toHaveText("Saved");
  await expect(host.getByRole("button", { name: /^Approve photos first/ })).toContainText("On");
  await host.keyboard.press("Escape");

  expect(navigations).toBe(0);
  expect(await host.evaluate(() => (window as unknown as { marker: string }).marker)).toBe("same-page");
  expect(Math.abs((await host.evaluate(() => window.scrollY)) - beforeSheet)).toBeLessThan(5);
  await expect(host).toHaveURL(/\/host\/events\/\d+\/settings$/);
  await expect(host.locator(".welcome-form textarea")).toHaveValue("See you there");
  await host.reload();
  await expect(host.locator(".welcome-form textarea")).toHaveValue("See you there");
  await expect(host.getByRole("button", { name: /^Approve photos first/ })).toContainText("On");
});

test("a setting switch is disabled with a spinner while saving and flips back on failure", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'spin-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Spin party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await withPaidPlan(host);

  await host.route(/\/host\/events\/\d+\/approval(\?|$)/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ status: 500, body: "nope" });
  });
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Approve photos first/ }).click();
  const approval = host.getByRole("switch", { name: APPROVAL });
  await approval.click();
  await expect(approval).toBeDisabled();
  await expect(host.locator(".switch-row.saving")).toHaveCount(1);
  await expect(host.locator("#toast")).toHaveText("Couldn’t save. Try again.");
  await expect(approval).toBeEnabled();
  await expect(approval).not.toBeChecked();
  await expect(host.locator(".switch-row.saving")).toHaveCount(0);
});

test("a failed password save leaves the protect switch alone", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'pw-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Pw party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await withPaidPlan(host);

  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Who can join/ }).click();
  const protect = host.getByRole("switch", { name: "Password protect this event" });
  await protect.check();
  await host.getByLabel("Password", { exact: true }).fill("hunter22");
  await host.getByRole("button", { name: "Save password" }).click();
  await expect(host.locator("#toast")).toHaveText("Saved");
  await expect(protect).toBeChecked();

  await host.route(/\/host\/events\/\d+\/password(\?|$)/, (route) => route.fulfill({ status: 500, body: "nope" }));
  await host.getByLabel("New password").fill("another-one");
  await host.getByRole("button", { name: "Change password" }).click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t save. Try again.");
  await expect(protect).toBeChecked();
});

test("a save button is disabled and busy while its request runs", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'busy-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Busy party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  await host.route(/\/host\/events\/\d+\/welcome(\?|$)/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await goToHostPage(host, "Look");
  await host.getByRole("button", { name: /^Welcome note/ }).click();
  await host.getByRole("textbox", { name: "Welcome note" }).fill("Hello");
  const save = host.locator(".welcome-form").getByRole("button", { name: "Save" });
  const width = (await save.boundingBox())!.width;
  await save.click();
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute("aria-busy", "true");
  expect(Math.abs((await save.boundingBox())!.width - width)).toBeLessThan(1);
  await expect(host.locator("#toast")).toHaveText("Saved");
  await expect(host.locator(".welcome-form").getByRole("button", { name: "Save" })).not.toHaveAttribute("aria-busy", "true");
});

test("a new event shows a confirmation toast that goes away", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'created-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.clock.install();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Toast party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const toast = host.locator("#toast");
  await expect(toast).toHaveText("Event created. Share the link or print the kit.");
  await expect(toast.getByRole("status")).toHaveText("Event created. Share the link or print the kit.");
  await host.clock.fastForward(12_000);
  await expect(toast).toBeHidden();
  await host.reload();
  await expect(toast).toBeHidden();
  await context.close();
});

test("a sheet gives focus back to its own button, not to the one before it", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: `Sheet focus ${RUN}` });
  await host.goto(`/host/events/${id}`);
  await host.locator("#show-qr").click();
  await host.keyboard.press("Escape");
  await expect(host.locator("#show-qr")).toBeFocused();

  const noteRow = host.locator('#checklist [data-sheet="welcome-sheet"]');
  await noteRow.click();
  await expect(host.locator("#welcome-sheet")).toBeVisible();
  await host.keyboard.press("Escape");
  await expect(host.locator("#welcome-sheet")).toBeHidden();
  await expect(noteRow).toBeFocused();
});

test("saving by keyboard keeps the host's place in the sheet, on the page and in the checklist", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: `Save focus ${RUN}` });
  await host.goto(`/host/events/${id}/settings`);
  const row = host.locator('#settings-card [data-sheet="reactions-sheet"]');
  await row.focus();
  await host.keyboard.press("Enter");
  const comments = host.locator("#reactions-sheet").getByRole("switch", { name: "Comments" });
  await comments.focus();
  await host.keyboard.press("Space");
  await expect(host.locator("#toast")).toHaveText("Saved");
  await expect(comments).not.toBeChecked();
  await expect(comments).toBeFocused();

  let answer: () => void = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await host.route("**/comments", async (route) => {
    await held;
    await route.continue();
  });
  const likes = host.locator("#reactions-sheet").getByRole("switch", { name: "Likes" });
  await host.keyboard.press("Space");
  await expect(comments).toBeDisabled();
  await likes.focus();
  answer();
  await expect(comments).toBeEnabled();
  await expect(comments).toBeChecked();
  await expect(likes).toBeFocused();

  await host.keyboard.press("Escape");
  await expect(host.locator("#reactions-sheet")).toBeHidden();
  await expect(row).toBeFocused();

  await host.goto(`/host/events/${id}`);
  const printed = host.getByRole("button", { name: "Print the kit" });
  await printed.focus();
  await host.keyboard.press("Enter");
  await expect(printed).toHaveAttribute("aria-pressed", "true");
  await expect(printed).toBeFocused();
});

test("saving one setting keeps what was typed in another form of the same sheet", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: `Two forms ${RUN}`, viewport: VIEWPORT });
  await host.goto(`/host/events/${id}/settings`);
  await host.locator('#settings-card [data-sheet="join-sheet"]').click();
  const sheet = host.getByRole("dialog", { name: "Who can join" });
  await sheet.getByRole("switch", { name: "Password protect this event" }).click();
  await sheet.getByLabel("Password", { exact: true }).fill("sunflower");
  await sheet.getByRole("switch", { name: "Invite-only" }).click();
  await expect(host.locator("#toast")).toContainText("Saved");
  await expect(sheet.getByRole("switch", { name: "Invite-only" })).toBeChecked();
  await expect(sheet.getByRole("switch", { name: "Password protect this event" })).toBeChecked();
  await expect(sheet.getByLabel("Password", { exact: true })).toHaveValue("sunflower");
  await sheet.getByRole("button", { name: "Save password" }).click();
  await expect(sheet.getByRole("button", { name: "Change password" })).toBeVisible();
  await expect(sheet.getByLabel("New password")).toHaveValue("");
});

test("a new challenge's field is empty again once the challenge is saved", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: `Challenge ${RUN}`, viewport: VIEWPORT });
  await host.goto(`/host/events/${id}/guest-page`);
  await host.locator('#guest-card [data-sheet="challenges-sheet"]').click();
  const sheet = host.getByRole("dialog", { name: "Photo challenges" });
  await sheet.getByLabel("New challenge").fill("The cake");
  await host.keyboard.press("Enter");
  await expect(host.locator("#toast")).toContainText("Saved");
  await expect(sheet).toContainText("The cake");
  await expect(sheet.getByLabel("New challenge")).toHaveValue("");
});
