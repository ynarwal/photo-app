import { hostEvent } from "./host-event";
import { expect, test, type Page } from "./test";

const message = (host: Page) => host.locator("#toast-message");
const settingRow = (host: Page, name: RegExp) => host.locator("section.event").getByRole("button", { name });

test("renaming, extending and revoking say what changed and go back to the row", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Said aloud" });
  const settings = `/host/events/${id}/settings`;
  await host.goto(settings);

  await settingRow(host, /^Name and date/).click();
  await host.locator("#details-sheet").getByLabel("Event name").fill("Said twice");
  await host.locator("#details-sheet").getByRole("button", { name: "Save" }).click();
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Said twice");
  await expect(message(host)).toHaveText("Name and date saved.");
  await expect(settingRow(host, /^Name and date/)).toBeFocused();

  await settingRow(host, /^Extend by 90 days/).click();
  await host.locator("#extend-sheet").getByRole("button", { name: "Extend by 90 days" }).click();
  await expect(message(host)).toHaveText("Extended by 90 days.");
  await expect(settingRow(host, /^Name and date/)).toBeFocused();

  await settingRow(host, /^Revoke link/).click();
  await host.getByRole("button", { name: "Revoke and make a new link" }).click();
  await expect(message(host)).toHaveText("The old link has stopped working. Share the new one with your guests.");
  await expect(settingRow(host, /^Revoke link/)).toBeFocused();
  await expect(settingRow(host, /^Revoke link/)).toBeInViewport();

  await host.goto(settings);
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Said twice");
  await expect(host.locator("#toast")).toBeHidden();
  expect((await host.context().cookies()).map((cookie) => cookie.name)).not.toContain("host_saved");
});

test("extending from Share says so there", async ({ browser }) => {
  const soon = Date.now() + 3 * 86_400_000;
  const { host, id } = await hostEvent(browser, { name: "Nearly over", settings: `expires_at = ${soon}` });
  await host.goto(`/host/events/${id}`);
  await host.locator(".extend-soon").click();
  await host.locator("#extend-sheet").getByRole("button", { name: "Extend by 90 days" }).click();
  await expect(host.locator(".extend-soon")).toHaveCount(0);
  await expect(message(host)).toHaveText("Extended by 90 days.");
  await expect(host.locator("#main")).toBeFocused();
});

test("a bad address in Invite only is refused beside the field, with the reason", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Invited", settings: "invite_only = 1" });
  await host.goto(`/host/events/${id}/settings`);
  await settingRow(host, /^Who can join/).click();
  const field = host.getByLabel("Invite a guest");
  await field.fill("jo@example");
  await host.getByRole("button", { name: "Send invitation" }).click();
  await expect(host.locator("#join-sheet").getByRole("alert")).toHaveText("Enter a valid email address.");
  await expect(field).toHaveAccessibleDescription("Enter a valid email address.");
  await expect(field).toHaveValue("jo@example");
  await expect(host.locator("#toast")).toBeHidden();

  host.on("dialog", (dialog) => void dialog.accept());
  await host.keyboard.press("Escape");
  await expect(host.locator("#join-sheet")).toBeHidden();
  await settingRow(host, /^Who can join/).click();
  await expect(host.locator("#join-sheet").getByRole("alert")).toHaveCount(0);
  await expect(field).toHaveAccessibleDescription("");
});

test("adding a suggested challenge moves on to the next suggestion, and from the last one back to the one before", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Challenged" });
  await host.goto(`/host/events/${id}/guest-page`);
  await settingRow(host, /^Photo challenges/).click();
  const sheet = host.locator("#challenges-sheet");
  const suggestions = sheet.locator(".suggestion");
  const names = await suggestions.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")!));
  const add = (name: string) => sheet.getByRole("button", { name, exact: true });

  await add(names[1]!).click();
  await expect(suggestions).toHaveCount(names.length - 1);
  await expect(add(names[2]!)).toBeFocused();
  await expect(add(names[2]!)).toBeInViewport();

  await add(names.at(-1)!).click();
  await expect(suggestions).toHaveCount(names.length - 2);
  await expect(add(names.at(-2)!)).toBeFocused();
});
