import { expect, test, type Page, type Request, type Route } from "./test";
import { doneButton, editButton, openMore, startEditing, toast } from "./edit-event";
import { hostEvent } from "./host-event";
import { runSql } from "./worker";

const NO_SIGNAL = "Couldn’t save. Check your signal and try again.";

// Holds every save to an address until the test lets it go.
async function holdSaves(page: Page, address: string) {
  const held: Route[] = [];
  await page.route(address, (route) => void held.push(route));
  return held;
}

function answerQuestions(page: Page) {
  const questions = { asked: [] as string[], accept: false };
  page.on("dialog", (dialog) => {
    questions.asked.push(dialog.message());
    return questions.accept ? dialog.accept() : dialog.dismiss();
  });
  return questions;
}

test("tapping Send invitation twice sends one, and an address typed meanwhile stays", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Invites", photos: 1, settings: "invite_only = 1" });
  await host.goto(path);
  await startEditing(host);
  const more = await openMore(host);
  await more.getByRole("button", { name: /^Who can join/ }).click();
  const sheet = host.getByRole("dialog", { name: "Who can join" });
  const email = sheet.getByLabel("Invite a guest");
  const send = sheet.getByRole("button", { name: "Send invitation" });
  const held = await holdSaves(host, "**/invites?**");

  await email.fill("ann@example.com");
  await send.dblclick();
  await expect(send).toBeDisabled();
  await email.fill("bruno@example.com");
  await expect.poll(() => held.length).toBe(1);
  // Stands in for the server, which would send a real email.
  runSql(`INSERT INTO invites (event_id, email, token, created_at) VALUES (${id}, 'ann@example.com', 'invite-${id}', ${Date.now()})`);
  const parts = await host.request.get(`/host/events/${id}/edit`);
  await held[0]!.fulfill({ contentType: "text/html", body: await parts.text() });

  await expect(sheet.getByRole("listitem").filter({ hasText: "ann@example.com" })).toBeVisible();
  await expect(send).toBeEnabled();
  await expect(email).toHaveValue("bruno@example.com");
  await expect(email).toBeFocused();
  expect(held).toHaveLength(1);
});

test("a save that fails after its sheet was closed says so, keeps the host in Edit event and keeps the text", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Closed early", photos: 1 });
  await host.goto(path);
  const questions = answerQuestions(host);
  await startEditing(host);
  const held = await holdSaves(host, "**/details**");
  const sheet = host.getByRole("dialog", { name: "Name and date" });
  await host.getByRole("button", { name: "Edit name and date" }).click();
  await sheet.getByLabel("Event name").fill("Lost on the way");
  await sheet.getByRole("button", { name: "Save" }).click();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  expect(questions.asked).toEqual([]);

  await doneButton(host).click();
  await expect(doneButton(host)).toHaveAttribute("aria-busy", "true");
  await expect.poll(() => held.length).toBe(1);
  await held[0]!.abort();
  await expect(toast(host)).toHaveText(NO_SIGNAL);
  await expect(doneButton(host)).toBeEnabled();
  await expect(host.getByText("Tap anything outlined")).toBeVisible();

  await host.getByRole("button", { name: "Edit name and date" }).click();
  await expect(sheet.getByLabel("Event name")).toHaveValue("Lost on the way");
  await host.unroute("**/details**");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await doneButton(host).click();
  await expect(toast(host)).toHaveText("Done. Guests see your changes now.");
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Lost on the way");
  expect(questions.asked).toEqual([]);
});

test("a save that never gets an answer gives up, and the next one still goes through", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Stalled", photos: 1 });
  await host.clock.install();
  await host.goto(path);
  await startEditing(host);
  const held = await holdSaves(host, "**/details**");
  const sheet = host.getByRole("dialog", { name: "Name and date" });
  await host.getByRole("button", { name: "Edit name and date" }).click();
  await sheet.getByLabel("Event name").fill("Never answered");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => held.length).toBe(1);
  await expect(sheet.getByRole("button", { name: "Save" })).toBeDisabled();
  await host.clock.fastForward(31_000);
  await expect(sheet.getByRole("alert")).toHaveText(NO_SIGNAL);
  await expect(sheet.getByLabel("Event name")).toHaveValue("Never answered");

  await host.unroute("**/details**");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Never answered");
});

test("when one save fails and the next one works, the failure is what stays on screen", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "One of two", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  const more = await openMore(host);
  const held = await holdSaves(host, "**/just-me**");
  await more.getByRole("switch", { name: "Just me" }).click();
  await expect.poll(() => held.length).toBe(1);
  await more.getByRole("switch", { name: "Likes" }).click();
  await held[0]!.abort();
  await expect(more.getByRole("switch", { name: "Likes" })).not.toBeChecked();
  await expect(more.getByRole("switch", { name: "Likes" })).toBeEnabled();
  await expect(more.getByRole("switch", { name: "Just me" })).not.toBeChecked();
  await expect(toast(host)).toHaveText(NO_SIGNAL);
});

test("a switch whose answer got lost shows what the server saved", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Lost answer", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  const more = await openMore(host);
  const likes = more.getByRole("switch", { name: "Likes" });
  await expect(likes).toBeChecked();
  await host.route("**/likes**", async (route) => {
    await route.fetch({ maxRedirects: 0 });
    await route.abort();
  });
  await likes.click();
  await expect(toast(host)).toHaveText("Saved");
  await expect(likes).not.toBeChecked();
  await expect(likes).toBeEnabled();
});

test("unsaved text is asked about before a sheet closes or Done is tapped, and a cover saved elsewhere leaves it alone", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Drafts", photos: 2 });
  await host.goto(path);
  const questions = answerQuestions(host);
  await startEditing(host);
  const sheet = host.getByRole("dialog", { name: "Welcome note" });
  const note = sheet.getByRole("textbox", { name: "Welcome note" });
  await host.getByRole("button", { name: "Add a welcome note" }).click();
  await note.fill("Half a thought");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeVisible();
  await host.keyboard.press("Escape");
  await expect(sheet).toBeVisible();
  await host.goBack();
  await expect(sheet).toBeVisible();
  await expect(note).toHaveValue("Half a thought");
  expect(questions.asked).toEqual(["Discard changes?", "Discard changes?", "Discard changes?"]);

  // A failed save is what leaves text behind in a closed sheet.
  const held = await holdSaves(host, "**/welcome**");
  await sheet.getByRole("button", { name: "Save note" }).click();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect.poll(() => held.length).toBe(1);
  await held[0]!.abort();
  await expect(toast(host)).toHaveText(NO_SIGNAL);
  await host.unroute("**/welcome**");
  await host.getByRole("button", { name: "Add a cover" }).click();
  await host.getByRole("button", { name: /^Use photo / }).first().click();
  await expect(host.getByRole("button", { name: "Edit the cover photo" })).toBeVisible();
  // The sheet is closed, so its field has no role to find it by.
  await expect(host.locator("#welcome-sheet textarea")).toHaveValue("Half a thought");

  await doneButton(host).click();
  await expect.poll(() => questions.asked.length).toBe(4);
  await expect(host.getByText("Tap anything outlined")).toBeVisible();
  questions.accept = true;
  await doneButton(host).click();
  await expect(editButton(host)).toBeVisible();
  await expect(host.locator("#welcome")).toHaveCount(0);
});

test("an old error is gone when its sheet opens again", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Old error", photos: 1 });
  await host.goto(path);
  answerQuestions(host).accept = true;
  await startEditing(host);
  const sheet = host.getByRole("dialog", { name: "Name and date" });
  await host.route("**/details**", (route) => route.abort());
  await host.getByRole("button", { name: "Edit name and date" }).click();
  await sheet.getByLabel("Event name").fill("Not today");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toHaveText(NO_SIGNAL);
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  await host.getByRole("button", { name: "Edit name and date" }).click();
  await expect(sheet.getByLabel("Event name")).toHaveValue("Old error");
  await expect(sheet.getByRole("alert")).toHaveCount(0);
});

test("a password that was never saved doesn't leave its switch on", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "No password", photos: 1 });
  await host.goto(path);
  const questions = answerQuestions(host);
  await startEditing(host);
  const more = await openMore(host);
  const sheet = host.getByRole("dialog", { name: "Who can join" });
  const protect = sheet.getByRole("switch", { name: "Password protect this event" });
  await more.getByRole("button", { name: /^Who can join/ }).click();
  await protect.click();
  await expect(sheet.getByLabel("Password", { exact: true })).toBeVisible();
  await host.goBack();
  await expect(sheet).toBeVisible();
  await expect(host.locator("#edit-more-sheet")).toHaveAttribute("open");
  questions.accept = true;
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  await expect(more).toBeVisible();
  expect(questions.asked).toEqual(["Discard changes?", "Discard changes?"]);
  await more.getByRole("button", { name: /^Who can join/ }).click();
  await expect(protect).not.toBeChecked();
  await expect(sheet.getByLabel("Password", { exact: true })).toBeHidden();
});

test("turning password protection off hides the password box and saves", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Password off", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  const more = await openMore(host);
  const whoCanJoin = more.getByRole("button", { name: /^Who can join/ });
  await whoCanJoin.click();
  const sheet = host.getByRole("dialog", { name: "Who can join" });
  const protect = sheet.getByRole("switch", { name: "Password protect this event" });
  const box = sheet.locator('input[name="password"]');

  await protect.click();
  await expect(box).toBeVisible();
  await protect.click();
  await expect(box).toBeHidden();
  await expect(toast(host)).toHaveText("Saved");
  await expect(protect).not.toBeChecked();

  await protect.click();
  await box.fill("hunter22");
  await sheet.getByRole("button", { name: "Save password" }).click();
  await expect(sheet.getByRole("button", { name: "Change password" })).toBeVisible();

  await host.route("**/password**", (route) => route.abort());
  await protect.click();
  await expect(sheet.getByRole("alert")).toHaveText(NO_SIGNAL);
  await expect(protect).toBeChecked();
  await expect(box).toBeVisible();

  await host.unroute("**/password**");
  const saved = host.waitForResponse("**/password**");
  await protect.click();
  await saved;
  await expect(sheet.getByRole("alert")).toHaveCount(0);
  await expect(box).toBeHidden();
  await host.reload();
  await startEditing(host);
  await openMore(host);
  await whoCanJoin.click();
  await expect(protect).not.toBeChecked();
  await expect(box).toBeHidden();
});

test("a note and a challenge added on another phone can be edited on a page that was already open", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Two phones", photos: 1 });
  await host.goto(path);
  runSql(`UPDATE events SET welcome_note = 'From my laptop' WHERE id = ${id}`);
  runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (${id}, 'The cake', 1, 1)`);
  await startEditing(host);
  await expect(host.getByRole("button", { name: "Edit photo challenges" })).toBeVisible();
  await host.getByRole("button", { name: "Edit the welcome note" }).click();
  const sheet = host.getByRole("dialog", { name: "Welcome note" });
  await expect(sheet.getByRole("textbox", { name: "Welcome note" })).toHaveValue("From my laptop");
  await sheet.getByRole("textbox", { name: "Welcome note" }).fill("From my phone");
  await sheet.getByRole("button", { name: "Save note" }).click();
  await expect(host.locator("#welcome")).toContainText("From my phone");
  await expect(host.locator("#welcome").getByRole("button", { name: "Edit the welcome note" })).toBeVisible();
});

// The page is drawn again after the save's answer and once more after the event page has loaded, and the host may be back on the page by then.
test.describe("a keyboard host stays on the button that opened the sheet", () => {
  test.use({ serviceWorkers: "block" });

  // Holds the answers to matching requests until the returned function is called.
  async function hold(host: Page, isHeld: (request: Request) => boolean): Promise<() => void> {
    let release = () => {};
    const released = new Promise<void>((resolve) => { release = resolve; });
    await host.route((url) => /^\/(e|host\/events)\//.test(url.pathname), async (route) => {
      if (isHeld(route.request())) await released;
      await route.fallback();
    });
    return () => release();
  }

  const isPageAgain = (request: Request) => request.method() === "GET" && /^\/e\/[^/]+$/.test(new URL(request.url()).pathname);
  const isSave = (request: Request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/challenges");

  for (const [late, isHeld] of [["the page", isPageAgain], ["the save", isSave]] as const) {
    test(`when ${late} comes back after the sheet has closed`, async ({ browser }) => {
      const { host, id, path } = await hostEvent(browser, { name: "Late answer", photos: 1 });
      runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (${id}, 'First kiss', 1, 1)`);
      await host.goto(path);
      await startEditing(host);
      const release = await hold(host, isHeld);
      const pencil = host.getByRole("button", { name: "Edit photo challenges" });
      await pencil.focus();
      await host.keyboard.press("Enter");
      const sheet = host.getByRole("dialog", { name: "Photo challenges" });
      const asked = host.waitForRequest(isHeld);
      await sheet.getByLabel("New challenge").fill("The cake");
      await host.keyboard.press("Enter");
      await asked;
      await sheet.getByRole("button", { name: "Close" }).click();
      await expect(sheet).toBeHidden();
      await expect(pencil).toBeFocused();
      await expect(host.locator("#challenges")).not.toContainText("The cake");

      release();
      await expect(host.locator("#challenges")).toContainText("The cake");
      await expect(pencil).toBeFocused();
    });
  }

  test("when saving the welcome note closes its sheet", async ({ browser }) => {
    const { host, path } = await hostEvent(browser, { name: "Note", photos: 1, settings: "welcome_note = 'Hello'" });
    await host.goto(path);
    await startEditing(host);
    const pencil = host.getByRole("button", { name: "Edit the welcome note" });
    await pencil.focus();
    await host.keyboard.press("Enter");
    await host.getByRole("textbox", { name: "Welcome note" }).fill("Hello all");
    await host.getByRole("button", { name: "Save note" }).focus();
    await host.keyboard.press("Enter");
    await expect(host.locator("#welcome")).toContainText("Hello all");
    await expect(pencil).toBeFocused();
  });
});

test("adding a suggested challenge moves a keyboard host on to the next one, and after the last to New challenge", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Suggested", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  await host.getByRole("button", { name: "Add photo challenges" }).press("Enter");
  const sheet = host.getByRole("dialog", { name: "Photo challenges" });
  const suggestions = sheet.locator(".suggestion");
  const names = await suggestions.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")!));
  const add = (name: string) => sheet.getByRole("button", { name, exact: true });

  await add(names[1]!).press("Enter");
  await expect(suggestions).toHaveCount(names.length - 1);
  await expect(add(names[2]!)).toBeFocused();
  await expect(add(names[2]!)).toBeInViewport();

  await add(names.at(-1)!).press("Enter");
  await expect(suggestions).toHaveCount(names.length - 2);
  await expect(add(names.at(-2)!)).toBeFocused();

  for (let left = names.length - 3; left >= 0; left--) {
    await host.keyboard.press("Enter");
    await expect(suggestions).toHaveCount(left);
  }
  await expect(sheet.getByLabel("New challenge")).toBeFocused();
});

test("a host can see the event password while setting it, and a guest while typing it", async ({ browser, page }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Show password" });
  await host.goto(`/host/events/${id}/settings`);
  await host.getByRole("button", { name: /^Who can join/ }).click();
  const sheet = host.getByRole("dialog", { name: "Who can join" });
  await sheet.getByRole("switch", { name: "Password protect this event" }).click();
  const hostField = sheet.locator('input[name="password"]');
  await hostField.fill("hunter22");
  await expect(hostField).toHaveAttribute("type", "password");
  await sheet.getByRole("button", { name: "Show password" }).click();
  await expect(hostField).toHaveAttribute("type", "text");
  await sheet.getByRole("button", { name: "Save password" }).click();
  await expect(sheet.getByRole("button", { name: "Change password" })).toBeVisible();

  await page.goto(path);
  const guestField = page.locator('input[name="password"]');
  await guestField.fill("hunter22");
  const show = page.getByRole("button", { name: "Show password" });
  const field = (await guestField.boundingBox())!;
  const button = (await show.boundingBox())!;
  expect(button.height).toBeGreaterThanOrEqual(44);
  expect(button.y).toBeGreaterThanOrEqual(field.y);
  expect(button.x + button.width).toBeLessThanOrEqual(field.x + field.width);

  await show.click();
  await expect(guestField).toHaveAttribute("type", "text");
  await expect(guestField).toBeFocused();
  await expect(guestField).toHaveValue("hunter22");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(guestField).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#top h1")).toHaveText("Show password");
  await expect(guestField).toHaveCount(0);
});
