import { expect, test } from "./test";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("an empty Mine tab shows only its own message, under the tabs", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: "Empty Mine", photos: 1 });
  await page.goto(path);
  await expect(page.locator("#create-event")).toBeVisible();
  const tabs = page.locator("#tabs");
  await tabs.getByRole("button", { name: "Mine" }).click();

  const message = page.getByText("Photos you add show up here");
  await expect(message).toBeVisible();
  await expect(page.locator("#create-event")).toBeHidden();
  await expect(page.locator("#select-toggle")).toBeHidden();
  await expect(tabs.getByRole("button", { name: "Albums" })).toBeVisible();
  const tabsBox = (await tabs.boundingBox())!;
  const messageBox = (await message.boundingBox())!;
  const gap = messageBox.y - (tabsBox.y + tabsBox.height);
  expect(gap).toBeGreaterThanOrEqual(24);
  expect(gap).toBeLessThanOrEqual(80);

  await tabs.getByRole("button", { name: "All photos" }).click();
  await expect(page.locator("#create-event")).toBeVisible();
  await expect(page.locator("#select-toggle")).toBeVisible();
});

test("an empty album keeps the other tabs and doesn't ask for a first photo the guest has added", async ({ browser, page }) => {
  const revealAt = Date.now() + 86_400_000;
  const { id, path } = await hostEvent(browser, { name: "Empty album", photos: 1, settings: `reveal_mode = 'at', reveal_at = ${revealAt}` });
  runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${id}, 'Cake', ${Date.now()})`);
  await page.goto(path);
  await expect(page.getByText("Add your first photo")).toBeVisible();
  await joinAs(page, "Eve");
  await page.locator("#pick").setInputFiles([{ name: "e.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(1);

  const tabs = page.locator("#tabs");
  await tabs.getByRole("button", { name: "Cake" }).click();
  await expect(page.getByText("No photos here yet")).toBeVisible();
  await expect(page.getByText("Add your first photo")).toBeHidden();
  await expect(tabs.getByRole("button", { name: "Mine" })).toBeVisible();
  await expect(tabs.getByRole("button", { name: "Albums" })).toBeVisible();
  await expect(page.locator("#select-toggle")).toBeHidden();
});
