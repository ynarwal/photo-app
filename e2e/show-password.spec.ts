import { hostEvent } from "./host-event";
import { expect, test } from "./test";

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
