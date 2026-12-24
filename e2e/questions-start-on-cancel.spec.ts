import { randomUUID } from "node:crypto";
import { hostEvent } from "./host-event";
import { goToHostPage } from "./host-pages";
import { openReview } from "./photo-review";
import { expect, test, type Locator } from "./test";
import { HTTP_SERVER, runSql } from "./worker";

const PHONE = { width: 390, height: 844 };

test.use({ viewport: PHONE, expectedBrowserErrors: /Failed to load resource/ });

async function startsOnCancel(sheet: Locator, warning: RegExp): Promise<void> {
  const cancel = sheet.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await expect(cancel).toBeInViewport();
  await expect(sheet).toHaveAccessibleDescription(warning);
  await cancel.press("Enter");
  await expect(sheet).toBeHidden();
}

test("Enter pressed twice on a waiting photo's Delete leaves the photo there", async ({ page }) => {
  await openReview(page, HTTP_SERVER, { waiting: 2 });
  const remove = page.getByRole("button", { name: "Delete photo by Guest 01" });
  await remove.press("Enter");
  await startsOnCancel(page.getByRole("dialog", { name: "Delete this photo?" }), /can’t be undone/);
  await expect(remove).toBeFocused();
  await expect(page.locator(".pending-photo")).toHaveCount(2);
});

test("Enter pressed twice on a guestbook note's Delete leaves the note there", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Kept note", viewport: PHONE });
  runSql(`INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES ('${randomUUID()}', ${id}, 'Cleo', 'Lovely day', ${Date.now()})`);
  await host.goto(`${path}#guestbook`);
  const remove = host.getByRole("button", { name: "Delete message from Cleo" });
  await remove.press("Enter");
  await startsOnCancel(host.getByRole("dialog", { name: "Delete this message for everyone?" }), /can’t be undone/);
  await expect(remove).toBeFocused();
  await expect(host.locator("#gb-list li")).toHaveCount(1);
});

test("the questions before deleting an event and replacing its link start on Cancel and read out what is lost", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Kept event", viewport: PHONE });
  await host.goto(`/host/events/${id}`);
  await goToHostPage(host, "Settings");

  await host.locator('[data-sheet="delete-event-sheet"]').press("Enter");
  await startsOnCancel(host.locator("#delete-event-sheet"), /Every photo is deleted for good.*isn’t refunded/);
  await expect(host).toHaveURL(/\/settings$/);

  await host.locator('[data-sheet="revoke-sheet"]').press("Enter");
  await startsOnCancel(host.locator("#revoke-sheet"), /shared links will stop working/);
});

test("deleting an album keeps the host's place in the sheet it was deleted from", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "One album fewer", viewport: PHONE });
  runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${id}, 'Vows', ${Date.now()})`);
  await host.goto(path);
  await host.getByRole("button", { name: "Vows" }).click();
  await host.getByRole("button", { name: "Filter and sort" }).press("Enter");
  const sheet = host.locator("#filter-sheet");
  await sheet.getByRole("button", { name: "Delete album" }).press("Enter");
  await host.locator("#album-delete-confirm").press("Enter");
  await expect(host.locator("#tabs .tab", { hasText: "Vows" })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Delete album" })).toBeHidden();
  await expect(sheet.getByRole("button", { name: "New album" })).toBeFocused();
});
