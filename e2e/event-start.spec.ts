import { expect, test, type Page } from "./test";
import { addPhotosToEvent, hostEvent } from "./host-event";
import { goToHostPage } from "./host-pages";
import { joinAs } from "./join";
import { distinct, TODAY } from "./worker";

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

test("a guest sees when an event starts and can't add photos, until the host changes the date to today", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Early birds", settings: IN_FIVE_DAYS });
  const guest = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
  await guest.goto(path);
  const startDate = guest.locator("#before-start");
  await expect(startDate).toContainText(/^Starts [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2,3}( \d{4})?\. You can add photos from the day before\.$/);
  await expect(startDate).toBeInViewport({ ratio: 1 });
  await expect(addButton(guest)).toBeHidden();
  await expect(guest.getByRole("button", { name: "Take a photo" })).toBeHidden();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#not-started")).toContainText("Until then only you can, up to 10 to try it out.");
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
  await expect(guest.locator("#grid figure")).toHaveCount(1);
  await expect(guest.locator("#status")).toHaveText(/uploaded/);
});

test("a page left open since before the event shows the buttons by itself once it starts", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Left open", settings: IN_FIVE_DAYS });
  const guest = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await guest.clock.install();
  await guest.goto(path);
  await expect(guest.locator("#before-start")).toBeVisible();

  const details = await openDetails(host, id);
  await details.getByLabel("Date", { exact: true }).fill(TODAY);
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");

  const checked = guest.waitForResponse((response) => response.url().includes("/slideshow/photos"));
  await guest.clock.fastForward(5 * 60_000);
  await checked;
  await expect(guest.locator("#before-start")).toHaveCount(0);
  await expect(addButton(guest)).toBeVisible();
  await expect(guest.getByRole("button", { name: "Take a photo" })).toBeVisible();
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
