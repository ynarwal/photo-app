import { randomBytes } from "node:crypto";
import { expect, test, type Locator } from "./test";
import { doneButton, editButton, openMore, startEditing, toast } from "./edit-event";
import { addPhoto, hostEvent, signedInPage } from "./host-event";
import { runSql } from "./worker";

test("a host edits the name, the note and a switch on the event page, and a guest sees the changes", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Old name", photos: 2 });
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(path);
  await expect(guest.locator("#grid .like")).toHaveCount(2);

  await host.goto(path);
  await startEditing(host);
  await host.getByRole("button", { name: "Edit name and date" }).click();
  await host.getByLabel("Event name").fill("New name");
  await host.getByRole("dialog", { name: "Name and date" }).getByRole("button", { name: "Save" }).click();
  await expect(toast(host)).toHaveText("Saved. Guests see it now.");
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("New name");
  await expect(host.getByRole("button", { name: "Edit name and date" })).toBeFocused();

  await host.getByRole("button", { name: "Add a welcome note" }).click();
  await host.getByRole("textbox", { name: "Welcome note" }).fill("So happy you are here");
  await host.getByRole("button", { name: "Save note" }).click();
  await expect(host.locator("#welcome")).toContainText("So happy you are here");
  await expect(host.getByRole("button", { name: "Edit the welcome note" })).toBeVisible();

  const more = await openMore(host);
  await more.getByRole("switch", { name: "Likes" }).click();
  await expect(toast(host)).toHaveText("Saved");
  await expect(more.getByRole("switch", { name: "Likes" })).not.toBeChecked();
  await expect(more.getByRole("switch", { name: "Comments" })).toBeChecked();
  await more.getByRole("button", { name: "Close" }).click();
  await expect(more).toBeHidden();
  await expect(doneButton(host)).toBeVisible();

  await doneButton(host).click();
  await expect(toast(host)).toHaveText("Done. Guests see your changes now.");
  await expect(editButton(host)).toBeVisible();

  await guest.reload();
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("New name");
  await expect(guest.locator("#welcome")).toContainText("So happy you are here");
  await expect(guest.locator("#grid figure")).toHaveCount(2);
  await expect(guest.locator("#grid .like")).toHaveCount(0);
});

test("a guest, another host and the guest preview never see Edit event", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Private", photos: 1 });
  const guest = await (await browser.newContext()).newPage();
  const otherHost = await signedInPage(browser, `other-${randomBytes(4).toString("hex")}@example.com`);
  for (const [page, address] of [[guest, path], [otherHost, path], [host, `${path}?preview=1`]] as const) {
    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Private");
    await expect(editButton(page)).toHaveCount(0);
    expect(await page.content()).not.toContain("edit-event");
  }
  await host.goto(path);
  await expect(editButton(host)).toBeVisible();
});

test("a save that fails keeps the sheet open, says why and keeps what was typed", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Keeps", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  await host.getByRole("button", { name: "Edit name and date" }).click();
  const sheet = host.getByRole("dialog", { name: "Name and date" });
  const name = sheet.getByLabel("Event name");
  const save = sheet.getByRole("button", { name: "Save" });

  await host.route("**/details**", (route) => route.abort());
  await name.fill("Typed without signal");
  await save.click();
  await expect(sheet.getByRole("alert")).toHaveText("Couldn’t save. Check your signal and try again.");
  await expect(name).toHaveValue("Typed without signal");
  await host.unroute("**/details**");

  await name.evaluate((input: HTMLInputElement) => input.removeAttribute("maxlength"));
  await name.fill("x".repeat(300));
  await save.click();
  await expect(sheet.getByRole("alert")).toContainText("200 characters or fewer");
  await expect(name).toHaveValue("x".repeat(300));
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Keeps");

  await name.fill("Second try");
  await save.click();
  await expect(sheet).toBeHidden();
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Second try");
});

test("the words under every outline stay readable while the mouse is over it", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Hover", photos: 1, settings: "welcome_note = 'Hello', welcome_signature = 'Maya'" });
  runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (${id}, 'The cake', 1, 1)`);
  await host.goto(path);
  await startEditing(host);
  const outlines = host.locator("button.edit-part:visible");
  await expect(outlines).toHaveCount(3);
  for (const outline of await outlines.all()) {
    await outline.hover();
    await expect(outline).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});

test("a switch just turned on is as green as one that was already on", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Green switch", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  const more = await openMore(host);
  const likes = more.getByRole("switch", { name: "Likes" });
  await likes.click();
  await expect(likes).not.toBeChecked();
  await expect(likes).toBeEnabled();
  await likes.click();
  await expect(likes).toBeChecked();
  await expect(likes).toBeEnabled();
  await expect(likes).toBeFocused();
  const green = await more.getByRole("switch", { name: "Comments" }).evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect(likes).toHaveCSS("background-color", green);
});

test("a switch that can't be saved goes back to what it was", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Switch", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  const more = await openMore(host);
  await host.route("**/just-me**", (route) => route.abort());
  await more.getByRole("switch", { name: "Just me" }).click();
  await expect(toast(host)).toContainText("Couldn’t save");
  await expect(more.getByRole("switch", { name: "Just me" })).not.toBeChecked();
});

test("a host picks a cover and it keeps the note", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Cover", photos: 2, settings: "welcome_note = 'Hello', welcome_signature = 'Maya'" });
  await host.goto(path);
  await startEditing(host);
  await host.getByRole("button", { name: "Add a cover" }).click();
  await expect(host.getByRole("button", { name: /^Use photo / })).toHaveCount(2);
  await expect(host.getByRole("button", { name: "No cover" })).toBeHidden();
  await host.getByRole("button", { name: /^Use photo / }).first().click();
  await expect(host.getByRole("button", { name: "Edit the cover photo" })).toBeVisible();
  await doneButton(host).click();
  await expect(toast(host)).toHaveText("Done. Guests see your changes now.");
  await expect(host.locator("#top #cover-open")).toBeVisible();
  await expect(host.locator("#welcome")).toContainText("Hello");
  await expect(host.locator("#welcome")).toContainText("From Maya");
});

test.describe("without the offline copy, which would answer before the stand-in for Stripe does", () => {
  test.use({ serviceWorkers: "block" });

  test("a paid setting on a free event leads to the plans", async ({ browser }) => {
    const { host, path } = await hostEvent(browser, { name: "Free", photos: 1, settings: "plan = 'free'" });
    await host.goto(path);
    await startEditing(host);
    await (await openMore(host)).getByRole("button", { name: /^Approval, password, invite-only and reveal/ }).click();
    const plans = host.locator("#upgrade-sheet");
    await expect(plans).toBeVisible();

    // Stands in for Stripe's page, which the real answer sends the host to.
    await host.route("**/upgrade", (route) => route.fulfill({ contentType: "text/html", body: `<h1>Checkout for ${route.request().postData()}</h1>` }));
    await plans.locator('form[action$="/upgrade"] button').first().click();
    await expect(host.getByRole("heading", { name: /^Checkout for tier=/ })).toBeVisible();
  });
});

test("Escape closes the sheet, then leaves the page as it was, and photos can't be opened until then", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "As it was", photos: 60, settings: "welcome_note = 'Hello'" });
  await host.goto(path);
  await host.getByRole("button", { name: "Got it" }).click();
  await expect(host.locator("#welcome")).toBeHidden();
  await host.evaluate(() => scrollTo(0, 500));
  await expect.poll(() => host.evaluate(() => scrollY)).toBe(500);
  // A real click would first scroll up to the bar.
  await editButton(host).dispatchEvent("click");
  await expect(doneButton(host)).toBeFocused();
  await expect(host.locator("#welcome")).toBeVisible();
  await expect(host.locator("#bar")).toBeHidden();

  const tile = host.locator("#grid button.open").first();
  await tile.scrollIntoViewIfNeeded();
  const box = await tile.boundingBox();
  await host.mouse.click(box!.x + 10, box!.y + 10);
  await expect(host.locator("dialog[open]")).toHaveCount(0);

  await host.getByRole("button", { name: "Edit the welcome note" }).click();
  await expect(host.getByRole("dialog", { name: "Welcome note" })).toBeVisible();
  await host.keyboard.press("Escape");
  await expect(host.getByRole("dialog", { name: "Welcome note" })).toBeHidden();
  await expect(doneButton(host)).toBeVisible();
  await host.keyboard.press("Escape");
  await expect(doneButton(host)).toBeHidden();
  await expect(host.locator("#bar")).toBeVisible();
  await expect(host.locator("#welcome")).toBeHidden();
  expect(await host.evaluate(() => scrollY)).toBe(500);
  await expect(editButton(host)).toBeFocused();
  await expect(host.locator("[inert]")).toHaveCount(0);
  await tile.click();
  await expect(host.locator("dialog[open]")).toHaveCount(1);
});

test("a photo that arrives while the host is editing waits, and is there afterwards", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Arrivals", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  addPhoto(id, "Bruno");
  const checked = host.waitForResponse(/\/slideshow\/photos/);
  await host.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await checked;
  await expect(host.locator("#new-photos")).toBeHidden();
  await host.getByRole("button", { name: "Edit name and date" }).click();
  await host.getByLabel("Event name").fill("Still editing");
  await host.getByRole("dialog", { name: "Name and date" }).getByRole("button", { name: "Save" }).click();
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Still editing");
  await doneButton(host).click();
  await expect(toast(host)).toHaveText("Done. Guests see your changes now.");
  await expect(host.locator("#grid figure")).toHaveCount(2);
});

test("photo challenges show on the page as they are saved", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Challenges", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  await host.getByRole("button", { name: /^Add photo challenges/ }).click();
  const sheet = host.getByRole("dialog", { name: "Photo challenges" });
  for (const challenge of ["First kiss", "The cake"]) {
    await sheet.getByLabel("New challenge").fill(challenge);
    await sheet.getByRole("button", { name: "Add", exact: true }).click();
    await expect(sheet.getByRole("listitem").filter({ hasText: challenge })).toBeVisible();
  }
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(host.locator("#challenges")).toContainText("The cake");
  await expect(host.getByRole("button", { name: "Edit photo challenges" })).toBeFocused();
});

test("a host whose photos are still uploading leaves Edit event without a reload", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Uploading", photos: 1 });
  await host.goto(path);
  // The page sets this while photos upload, so the browser warns before leaving.
  await host.evaluate(() => {
    window.onbeforeunload = () => undefined;
  });
  await startEditing(host);
  await host.getByRole("button", { name: "Edit name and date" }).click();
  await host.getByLabel("Event name").fill("Renamed");
  await host.getByRole("dialog", { name: "Name and date" }).getByRole("button", { name: "Save" }).click();
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Renamed");
  await doneButton(host).click();
  await expect(toast(host)).toContainText("Reload the page once your photos are added");
  await expect(editButton(host)).toBeVisible();
  expect(await host.evaluate(() => window.onbeforeunload !== null)).toBe(true);
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Renamed");
});

test("Edit event says so when it can't open, and opens on the next try", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "No signal", photos: 1 });
  await host.goto(path);
  await host.route("**/host/events/*/edit", (route) => route.abort());
  await editButton(host).click();
  await expect(toast(host)).toHaveText("Couldn’t open Edit event. Try again.");
  await expect(doneButton(host)).toHaveCount(0);
  await host.unroute("**/host/events/*/edit");
  await startEditing(host);
  await expect(toast(host)).toBeHidden();
});

for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 740, height: 360 }]) {
  test(`at ${viewport.width} by ${viewport.height} More settings takes the place of the words Add photos, and a failure covers neither it nor a sheet`, async ({ browser }) => {
    const { host, path } = await hostEvent(browser, { name: "Words", photos: 1, viewport });
    await host.goto(path);
    const words = host.locator("#add .add-label");
    await expect(words).toBeInViewport({ ratio: 1 });
    await startEditing(host);
    await expect(words).toBeHidden();
    const moreButton = host.getByRole("button", { name: /^More settings/ });
    await expect(moreButton).toBeInViewport({ ratio: 1 });

    const more = await openMore(host);
    await host.route("**/just-me**", (route) => route.abort());
    await more.getByRole("switch", { name: "Just me" }).click();
    await expect(more.locator("#toast")).toHaveText("Couldn’t save. Check your signal and try again.");
    await expect(more.locator("#toast")).toBeInViewport({ ratio: 1 });
    const message = (await toast(host).boundingBox())!;
    expect(message.y + message.height).toBeLessThanOrEqual((await more.boundingBox())!.y);

    await more.getByRole("button", { name: "Close" }).click();
    await expect(more).toBeHidden();
    await expect(toast(host)).toBeVisible();
    await expect.poll(async () => { const box = (await toast(host).boundingBox())!; return box.y + box.height; }).toBeLessThanOrEqual((await moreButton.boundingBox())!.y);
    await host.keyboard.press("Escape");
    await expect(toast(host)).toBeHidden();
    await expect(doneButton(host)).toBeVisible();
    await doneButton(host).click();
    await expect(editButton(host)).toBeVisible();
    await expect(words).toBeInViewport({ ratio: 1 });
  });
}

test("extending an event keeps More settings open and shows the new days left", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Longer", photos: 1, settings: `expires_at = ${Date.now() + 40 * 86_400_000}` });
  await host.goto(path);
  await startEditing(host);
  await expect(host.locator("#dateline")).toContainText(/(39|40) days left/);
  const more = await openMore(host);
  await more.getByRole("button", { name: /^Extend by 90 days/ }).click();
  await host.locator("#extend-sheet").getByRole("button", { name: "Extend by 90 days" }).click();
  await expect(host.locator("#dateline")).toContainText(/(129|130) days left/);
  await expect(more).toBeVisible();
  await expect(more.getByRole("button", { name: /^Extend/ })).toHaveCount(0);
  await expect(more.getByRole("button", { name: "Close" })).toBeFocused();
});

test("revoking the link asks first, then ends on the host's page while the old link stops working", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Revoked", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  const more = await openMore(host);
  const sheet = host.locator("#revoke-sheet");
  await more.getByRole("button", { name: /^Revoke link/ }).click();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();
  await expect(more).toBeVisible();
  await more.getByRole("button", { name: /^Revoke link/ }).click();
  await sheet.getByRole("button", { name: "Revoke and make a new link" }).click();
  await expect(host).toHaveURL(new RegExp(`/host/events/${id}$`));
  expect((await host.request.get(path)).status()).toBe(404);
});

test("deleting the event asks first, then takes it away", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Deleted", photos: 1 });
  await host.goto(path);
  await startEditing(host);
  await (await openMore(host)).getByRole("button", { name: /^Delete event/ }).click();
  const sheet = host.locator("#delete-event-sheet");
  await expect(sheet).toContainText("1 photo will be deleted for good.");
  const confirm = sheet.getByRole("button", { name: "Delete event and photos" });
  await expect(confirm).toBeDisabled();
  await sheet.getByLabel("Type Deleted to delete it").fill("deleted");
  await confirm.click();
  await expect(host).toHaveURL(/\/host$/);
  expect((await host.request.get(path)).status()).toBe(404);
});

const boxOf = async (part: Locator) => (await part.boundingBox())!;

test("on a small phone the outline of the name and date goes round the whole photo count", async ({ browser }) => {
  for (const cover of ["NULL", "(SELECT id FROM photos WHERE event_id = events.id LIMIT 1)"]) {
    const { host, path } = await hostEvent(browser, { name: "Sam’s one-photo party", photos: 1, settings: `cover_photo_id = ${cover}`, viewport: { width: 320, height: 600 } });
    await host.goto(path);
    await startEditing(host);
    const outline = await boxOf(host.getByRole("button", { name: "Edit name and date" }));
    const count = await boxOf(host.locator("#top .photo-count"));
    const dot = await boxOf(host.locator("#top .live-dot"));
    const digits = await boxOf(host.locator("#counter"));
    expect(count.y + count.height).toBeLessThan(outline.y + outline.height);
    expect(count.x + count.width).toBeLessThan(outline.x + outline.width);
    expect(dot.y).toBeGreaterThan(digits.y);
    expect(dot.y).toBeLessThan(digits.y + digits.height);
  }
});

for (const viewport of [{ width: 320, height: 600 }, { width: 393, height: 760 }, { width: 844, height: 340 }, { width: 1280, height: 800 }]) {
  test(`at ${viewport.width}px the outlines line up with room between them, and the pencil covers no words`, async ({ browser }) => {
    const { host, id, path } = await hostEvent(browser, { name: "Outlines", photos: 1, settings: "welcome_note = 'Hello'", viewport });
    runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (${id}, 'The best outfit', 1, 1), (${id}, 'Someone laughing', 2, 2)`);
    await host.goto(path);
    await startEditing(host);

    const cover = await boxOf(host.getByRole("button", { name: "Add a cover" }));
    const challengesOutline = host.getByRole("button", { name: "Edit photo challenges" });
    const challenges = await boxOf(challengesOutline);
    const tabs = await boxOf(host.locator("#tabs"));
    expect(challenges.y - (cover.y + cover.height)).toBeGreaterThanOrEqual(12);
    expect(tabs.y - (challenges.y + challenges.height)).toBeGreaterThanOrEqual(12);
    const heading = await boxOf(host.locator("#challenges h2"));
    expect(heading.y - challenges.y).toBeGreaterThanOrEqual(8);

    const name = await boxOf(host.getByRole("button", { name: "Edit name and date" }));
    const note = await boxOf(host.getByRole("button", { name: "Edit the welcome note" }));
    for (const outline of [cover, challenges, note]) expect(outline.x).toBeCloseTo(name.x, 0);
    const fullWidth = viewport.width < 600 ? [cover, challenges, note] : [challenges, note];
    for (const outline of fullWidth) expect(outline.x + outline.width).toBeCloseTo(name.x + name.width, 0);

    const pencil = await boxOf(challengesOutline.locator(".edit-pen"));
    const tally = await boxOf(host.locator("#challenges .tally"));
    const card = await boxOf(host.locator("#challenges .challenge").first());
    expect(tally.x + tally.width).toBeLessThan(pencil.x);
    expect(pencil.y + pencil.height).toBeLessThanOrEqual(card.y);
  });
}

test("a new event with no photos or tabs shows no filter button in Edit event", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Fresh", settings: "plan = 'free'" });
  await host.goto(path);
  await expect(host.locator("#tabs")).toBeHidden();
  await startEditing(host);
  await expect(host.getByRole("button", { name: /^Add a welcome note/ })).toBeVisible();
  await expect(host.locator("#filter-btn")).toBeHidden();
});
