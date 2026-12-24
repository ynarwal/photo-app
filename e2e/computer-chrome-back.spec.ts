import { changeLink, expectOnlyLink } from "./going-back";
import { hostEvent } from "./host-event";
import { devices, expect, test, type Browser, type Page } from "./test";

// Playwright turns off the memory Chrome keeps pages in, so Back here works as it does for a host.
test.use({
  ...devices["Desktop Chrome"],
  channel: "chromium",
  launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"], args: ["--enable-features=BackForwardCache"] },
});

async function openPage(browser: Browser, page: string) {
  const { host, id } = await hostEvent(browser, { name: "Kept in memory", settings: "welcome_note = 'Hello'" });
  await host.addInitScript(() => addEventListener("pageshow", (e) => e.persisted && sessionStorage.setItem("came-from-memory", "yes")));
  await host.goto(`/host/events/${id}${page}`);
  return { host, id };
}

async function goBackFromMemory(host: Page) {
  await host.evaluate(() => history.back());
  await expect.poll(() => host.evaluate(() => sessionStorage.getItem("came-from-memory")).catch(() => null)).toBe("yes");
}

async function leaveWithUnsavedWords(host: Page) {
  await host.locator('[data-sheet="welcome-sheet"]').first().click();
  await host.locator("#welcome-sheet textarea").fill("Not saved yet");
  await host.goto("/host");
}

test("a page Chrome kept in memory shows only the new link after it changed", async ({ browser }) => {
  const { host, id } = await openPage(browser, "");
  await expect(host.locator(".copy")).toBeVisible();
  await host.goto("/host");
  const token = changeLink(id);
  await goBackFromMemory(host);
  await expectOnlyLink(host, token);
  await expect(host.locator(".copy")).toBeVisible();
});

test("a page Chrome kept in memory keeps the host's unsaved words while its link still works", async ({ browser }) => {
  const { host } = await openPage(browser, "/guest-page");
  await leaveWithUnsavedWords(host);
  await goBackFromMemory(host);
  await expect(host.locator("#welcome-sheet textarea")).toBeVisible();
  await expect(host.locator("#welcome-sheet textarea")).toHaveValue("Not saved yet");
});

test("a page Chrome kept in memory keeps the host's unsaved words with no signal, and drops a revoked link once it is back", async ({ browser }) => {
  const { host, id } = await openPage(browser, "/guest-page");
  await leaveWithUnsavedWords(host);
  const token = changeLink(id);
  await host.context().setOffline(true);
  await goBackFromMemory(host);
  await expect(host.locator("#welcome-sheet textarea")).toBeVisible();
  await expect(host.locator("#welcome-sheet textarea")).toHaveValue("Not saved yet");
  await host.context().setOffline(false);
  await expect(host.locator("#cover-sheet")).toHaveAttribute("data-share-token", token);
});

test("a page Chrome kept in memory stays with no signal, and loads again once it is back", async ({ browser }) => {
  const { host, id } = await openPage(browser, "");
  await expect(host.locator(".copy")).toBeVisible();
  await host.goto("/host");
  const token = changeLink(id);
  await host.context().setOffline(true);
  await goBackFromMemory(host);
  await expect(host.locator(".copy")).toBeVisible();
  await host.context().setOffline(false);
  await expectOnlyLink(host, token);
});

test("a page Chrome kept in memory with unsaved words still loses a link that was revoked", async ({ browser }) => {
  const { host, id } = await openPage(browser, "/guest-page");
  await leaveWithUnsavedWords(host);
  const token = changeLink(id);
  await goBackFromMemory(host);
  await expect(host.locator("#cover-sheet")).toHaveAttribute("data-share-token", token);
});
