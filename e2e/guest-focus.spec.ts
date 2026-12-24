import { addPhoto, hostEvent } from "./host-event";
import { expect, test, type Browser, type Page } from "./test";
import { BASE_URL } from "./worker";

async function guestPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  await context.addCookies([{ name: "guest_name", value: "Eve", url: BASE_URL }]);
  return context.newPage();
}

const readOut = (page: Page, words: string) => page.getByRole("status").filter({ hasText: words });

test("pressing Mine with no photos of their own keeps a guest's place and says what the tab is for", async ({ browser }) => {
  const { path } = await hostEvent(browser, { name: "Nothing yet", photos: 2 });
  const page = await guestPage(browser);
  await page.goto(path);
  const mine = page.getByRole("button", { name: "Mine", exact: true });
  await mine.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#empty-mine")).toBeVisible();
  await expect(mine).toBeFocused();
  await expect(readOut(page, "Photos you add show up here")).toHaveCount(1);
});

test("tapping new photos moves on to the first of them", async ({ browser }) => {
  const { id, path } = await hostEvent(browser, { name: "More photos", photos: 2 });
  const page = await guestPage(browser);
  await page.clock.install();
  await page.goto(path);
  await page.waitForResponse((res) => res.url().includes("/slideshow/photos"), { timeout: 15_000 }).catch(() => null);
  addPhoto(id, "Ana", Date.now() - 1000);
  const newest = addPhoto(id, "Ben");
  const button = page.locator("#new-photos");
  await expect(async () => {
    await page.clock.fastForward(20_000);
    await expect(button).toHaveText("2 new photos", { timeout: 1000 });
  }).toPass();
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#grid figure")).toHaveCount(4);
  await expect(page.locator(`button.open[data-id="${newest}"]`)).toBeFocused();
});
