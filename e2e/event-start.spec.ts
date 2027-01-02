import { expect, test, type Page } from "./test";
import { addPhotosToEvent, hostEvent } from "./host-event";
import { startEditing } from "./edit-event";
import { goToHostPage } from "./host-pages";
import { joinAs } from "./join";
import { distinct, runSql, TODAY } from "./worker";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const IN_FIVE_DAYS = "event_date = date('now', '+5 days')";
const DAY_MS = 86_400_000;

const addButton = (page: Page) => page.getByRole("button", { name: "Add photos" });
const dateIn = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

async function openDetails(host: Page, id: number) {
  await host.goto(`/host/events/${id}`);
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Name and date/ }).click();
  return host.locator("#details-sheet");
}

test("a guest can try an event out before it starts, until it holds 10 photos", async ({ browser }) => {
  const { path } = await hostEvent(browser, { name: "Trying early", photos: 9, settings: IN_FIVE_DAYS });
  const guest = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
  await guest.goto(path);
  const tryOut = guest.locator("#try-out");
  await expect(tryOut).toContainText(/^Starts [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2,3}( \d{4})?\. Until the day before, it takes up to 10 photos, to try it out\.$/);
  await expect(tryOut).toBeInViewport({ ratio: 1 });
  await expect(guest.locator("#before-start")).toBeHidden();
  await expect(guest.getByRole("button", { name: "Take a photo" })).toBeVisible();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("#status")).toHaveText(/uploaded/);

  await guest.locator("#pick").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("#status")).toContainText("1 photo wasn’t added. This event hasn’t started, so it holds up to 10 photos.");
  await expect(guest.locator("#status")).toContainText("and you can add photos from the day before.");
  await expect(guest.locator("#status")).not.toContainText("change the date");
});

test("once the 10 photos are used a guest sees when the event starts and can't add more, until the host changes the date to today", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Early birds", photos: 10, settings: IN_FIVE_DAYS });
  const guest = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
  await guest.goto(path);
  const startDate = guest.locator("#before-start");
  await expect(startDate).toContainText(/^Starts [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2,3}( \d{4})?\. You can add photos from the day before\.$/);
  await expect(startDate).toBeInViewport({ ratio: 1 });
  await expect(guest.locator("#try-out")).toBeHidden();
  await expect(addButton(guest)).toBeHidden();
  await expect(guest.getByRole("button", { name: "Take a photo" })).toBeHidden();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#not-started")).toContainText("Until the day before, you and your guests can add up to 10 photos in all, to try it out.");
  const details = await openDetails(host, id);
  await details.getByLabel("Date", { exact: true }).fill(TODAY);
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");
  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#not-started")).toHaveCount(0);

  await guest.reload();
  await expect(startDate).toHaveCount(0);
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("#grid figure")).toHaveCount(11);
  await expect(guest.locator("#status")).toHaveText(/uploaded/);
});

test("a page left open since before the event hides the buttons by itself once the 10 photos are used, and shows them once it starts", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Left open", photos: 9, settings: IN_FIVE_DAYS });
  const guest = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await guest.clock.install();
  await guest.goto(path);
  const camera = guest.getByRole("button", { name: "Take a photo" });
  const nextCheck = async () => {
    const checked = guest.waitForResponse((response) => response.url().includes("/slideshow/photos"));
    await guest.clock.fastForward(5 * 60_000);
    await checked;
  };
  await expect(guest.locator("#try-out")).toBeVisible();
  await expect(addButton(guest)).toBeVisible();

  addPhotosToEvent(path, 1);
  await nextCheck();
  await expect(guest.locator("#before-start")).toBeVisible();
  await expect(guest.locator("#try-out")).toBeHidden();
  await expect(addButton(guest)).toBeHidden();
  await expect(camera).toBeHidden();

  const details = await openDetails(host, id);
  await details.getByLabel("Date", { exact: true }).fill(TODAY);
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");

  await nextCheck();
  await expect(guest.locator("#before-start")).toBeHidden();
  await expect(guest.locator("#try-out")).toBeHidden();
  await expect(addButton(guest)).toBeVisible();
  await expect(camera).toBeVisible();
});

test("the host of an event dated next month reads how to start now, changes the date to today in Edit event, and the card is gone", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Next month", settings: "event_date = date('now', '+1 month')" });
  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#start-now")).toHaveText("To start now, change the date to today in Edit event.");

  await host.goto(path);
  await startEditing(host);
  await host.getByRole("button", { name: "Edit name and date" }).click();
  const sheet = host.getByRole("dialog", { name: "Name and date" });
  await sheet.getByLabel("Date", { exact: true }).fill(TODAY);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast")).toHaveText("Saved. Guests see it now.");

  await host.goto(`/host/events/${id}`);
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Next month");
  await expect(host.locator("#not-started")).toHaveCount(0);
  await expect(host.locator("#start-now")).toHaveCount(0);
});

test("the host tries out 10 photos before the event starts, and the next one says how to add more", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Trying it out", photos: 9, settings: IN_FIVE_DAYS });
  await host.goto(path);
  await expect(host.locator("#before-start")).toHaveCount(0);
  await host.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(host.locator("#status")).toHaveText(/uploaded/);

  await host.locator("#pick").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(host.locator("#status")).toContainText("1 photo wasn’t added. This event hasn’t started, so it holds up to 10 photos.");
  await expect(host.locator("#status")).toContainText("To add more now, change the date to today in Edit event.");
});

test("an event's dates can change with 100 photos and are fixed with 101, while its name can still change", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Busy party" });
  addPhotosToEvent(path, 100);
  const open = await openDetails(host, id);
  await open.getByLabel("Date", { exact: true }).fill(dateIn(-1));
  await open.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");

  addPhotosToEvent(path, 1);
  const fixed = await openDetails(host, id);
  const date = fixed.getByLabel("Date", { exact: true });
  await expect(fixed).toContainText("This event has more than 100 photos, so its dates are fixed.");
  await expect(date).toHaveValue(dateIn(-1));
  await expect(date).not.toBeEditable();
  await expect(fixed.getByLabel("Ends on (optional)")).not.toBeEditable();

  await date.evaluate((input: HTMLInputElement, later) => {
    input.readOnly = false;
    input.value = later;
  }, dateIn(1));
  await fixed.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast")).toContainText("This event has more than 100 photos, so its dates are fixed.");

  const renamed = await openDetails(host, id);
  await renamed.getByRole("textbox", { name: "Event name" }).fill("Very busy party");
  await renamed.getByRole("button", { name: "Save" }).click();
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Very busy party");
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");
});

test("the slideshow of an event that hasn't started says when it starts, until it starts", async ({ browser }) => {
  test.setTimeout(60_000);
  const { host, id, path } = await hostEvent(browser, { name: "Screen early", settings: IN_FIVE_DAYS });
  await host.clock.install();
  await host.goto(`${path}/slideshow`);
  const waiting = host.locator("#empty");
  await expect(waiting).toBeVisible();
  await expect(waiting.locator(".starts")).toHaveText(/^Starts [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2,3}( \d{4})?\.$/);
  await expect(waiting.getByText("Be the first to add a photo")).toBeVisible();
  await expect(waiting.getByText("Waiting for photos…")).toBeHidden();

  runSql(`UPDATE events SET event_date = date('now') WHERE id = ${id}`);
  await host.clock.fastForward(20_000);
  await expect(waiting.getByText("Waiting for photos…")).toBeVisible({ timeout: 30_000 });
  await expect(waiting.locator(".starts")).toBeHidden();
});

test("the slideshow of an event that has used its try-out photos stops asking for more", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Screen full", settings: IN_FIVE_DAYS });
  // Waiting for approval, so the screen has no photo to play and stays on its waiting screen.
  runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10)
    INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) SELECT 'held-${id}-' || n.i, ${id}, 'Cleo', 'image/jpeg', ${Date.now()} - n.i, 0 FROM n`);
  await host.goto(`${path}/slideshow`);
  const waiting = host.locator("#empty");
  await expect(waiting).toBeVisible();
  await expect(waiting.locator(".starts")).toHaveText(/^Starts .+\.$/);
  await expect(waiting).toContainText("Guests can add photos from the day before.");
  await expect(waiting.getByText("Be the first to add a photo")).toBeHidden();
});
