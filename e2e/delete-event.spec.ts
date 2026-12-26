import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { hostEvent } from "./host-event";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("a host deletes an event after confirming, and its link stops working", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'delete-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Delete party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  const link = await host.locator("section.event .copy").getAttribute("data-link");
  const guestPath = new URL(link!).pathname;
  const sheet = host.locator("#delete-event-sheet");

  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: "Delete event" }).click();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();
  expect((await host.request.get(guestPath)).status()).toBe(200);

  await host.getByRole("button", { name: "Delete event" }).click();
  await expect(sheet).toContainText("No photos have been added yet.");
  const confirm = sheet.getByRole("button", { name: "Delete event and photos" });
  const typed = sheet.getByLabel(`Type ${name} to delete it`);
  await expect(confirm).toBeDisabled();
  await typed.fill("Delete party");
  await expect(confirm).toBeDisabled();
  await typed.fill(`  ${name.toUpperCase()} `);
  await expect(confirm).toBeEnabled();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();
  await host.getByRole("button", { name: "Delete event" }).click();
  await expect(typed).toHaveValue("");
  await expect(confirm).toBeDisabled();
  await typed.fill(name);
  await confirm.click();
  await expect(host).toHaveURL(/\/host$/);
  await expect(host.locator("#toast")).toHaveText("Event deleted.");
  await expect(host.getByText(name)).toHaveCount(0);
  expect((await host.request.get(guestPath)).status()).toBe(404);
  await host.reload();
  await expect(host.locator("#toast")).toBeHidden();
  await context.close();
});

test("the question before deleting says how many photos and videos go", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Counted", photos: 3 });
  runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('clip-${RUN}', ${id}, 'Cleo', 'video/mp4', ${Date.now()})`);
  await host.goto(`/host/events/${id}/settings`);
  await host.getByRole("button", { name: "Delete event" }).click();
  const sheet = host.locator("#delete-event-sheet");
  await expect(sheet.locator("#delete-event-count")).toHaveText("3 photos and 1 video will be deleted for good.");
  await expect(sheet).toHaveAccessibleDescription(/^3 photos and 1 video will be deleted for good\./);
  await expect(sheet.getByRole("button", { name: "Delete event and photos" })).toBeDisabled();
});

test("the two warnings before deleting a paid event are set apart", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Paid" });
  await host.goto(`/host/events/${id}/settings`);
  await host.getByRole("button", { name: "Delete event" }).click();
  const warnings = host.locator("#delete-event-sheet .hint");
  await expect(warnings).toHaveCount(2);
  const [first, second] = [(await warnings.first().boundingBox())!, (await warnings.last().boundingBox())!];
  expect(second.y - (first.y + first.height)).toBeGreaterThanOrEqual(8);
});
