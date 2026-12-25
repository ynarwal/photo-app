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

test("reporting a photo leaves focus on the viewer's Close button", async ({ browser }) => {
  const { path } = await hostEvent(browser, { name: "Report it", photos: 2 });
  const page = await guestPage(browser);
  await page.goto(path);
  await page.locator("button.open").first().click();
  // The seeded photo has no id the server can report.
  await page.route("**/report", (route) => route.fulfill({ status: 204 }));
  await page.getByRole("button", { name: "Report to host" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog", { name: "Report this photo?" }).getByRole("button", { name: "Report", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#toast")).toHaveText("Reported. The host will take a look.");
  await expect(page.locator("#close")).toBeFocused();
});

test("a report answered at once still leaves focus on the viewer's Close button", async ({ browser }) => {
  const { path } = await hostEvent(browser, { name: "Quick report", photos: 2 });
  const page = await guestPage(browser);
  // Answer before the browser draws again, so the sheet's button never loses focus to being disabled.
  await page.addInitScript(() => {
    const realFetch = window.fetch;
    window.fetch = (input, init) => {
      const isReport = String(input).endsWith("/report");
      return isReport ? Promise.resolve(new Response(null, { status: 204 })) : realFetch(input, init);
    };
  });
  await page.goto(path);
  await page.locator("button.open").first().click();
  await page.getByRole("button", { name: "Report to host" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog", { name: "Report this photo?" }).getByRole("button", { name: "Report", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#toast")).toHaveText("Reported. The host will take a look.");
  await expect(page.locator("#close")).toBeFocused();
});

test("a slow report leaves focus where the guest has moved on to", async ({ browser }) => {
  const { path } = await hostEvent(browser, { name: "Slow report", photos: 2 });
  const page = await guestPage(browser);
  await page.goto(path);
  await page.locator("button.open").first().click();
  let answer = () => {};
  const isAnswered = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/report", async (route) => {
    await isAnswered;
    await route.fulfill({ status: 204 });
  });
  await page.getByRole("button", { name: "Report to host" }).click();
  const sheet = page.getByRole("dialog", { name: "Report this photo?" });
  await sheet.getByRole("button", { name: "Report", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  const comment = page.locator("#comments-btn");
  await comment.focus();
  answer();
  await expect(page.locator("#toast")).toHaveText("Reported. The host will take a look.");
  await expect(comment).toBeFocused();
});

test("downloading the QR code as a picture keeps focus on its button", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "QR" });
  await host.goto(`/host/events/${id}`);
  await host.locator("#show-qr").click();
  const png = host.locator("#download-qr-png");
  await png.focus();
  const download = host.waitForEvent("download");
  await host.keyboard.press("Enter");
  await download;
  await expect(png).toBeFocused();
});

test("a guest changes their name without the page loading again", async ({ browser }) => {
  const { path } = await hostEvent(browser, { name: "New name", photos: 1 });
  const page = await guestPage(browser);
  await page.goto(path);
  await page.evaluate(() => document.body.setAttribute("data-same-page", ""));
  const me = page.locator("#me");
  await me.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Your name" });
  await sheet.getByRole("textbox", { name: "Your name" }).fill("   ");
  await sheet.getByRole("button", { name: "Save name" }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("textbox", { name: "Your name" }).fill("Evelyn");
  await page.keyboard.press("Enter");
  await expect(sheet).toBeHidden();
  await expect(page.locator("#toast")).toHaveText("Name saved");
  await expect(me).toBeFocused();
  await expect(me).toHaveAccessibleName(/^Change your name, now Evelyn/);
  await expect(page.locator("body")).toHaveAttribute("data-same-page", "");
  await page.reload();
  await expect(page.locator("#me-name")).toHaveText("Evelyn");
});

test("on a phone the sheets that ask before deleting start on Cancel", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Careful", photos: 3 });
  await host.goto(path);
  await host.locator("button.open").first().click();
  await host.locator("#more-btn").click();
  await host.getByRole("button", { name: "Delete photo" }).click();
  await expect(host.locator("#delete-cancel")).toBeFocused();
  await host.locator("#delete-cancel").click();
  await host.locator("#close").click();
  await expect(host.locator("#viewer")).toBeHidden();

  for (const question of ["bulk-delete", "by-delete", "album-delete"]) {
    await host.locator(`#${question}-sheet`).evaluate((sheet) => (sheet as HTMLDialogElement).showModal());
    await expect(host.locator(`#${question}-cancel`)).toBeFocused();
    await host.keyboard.press("Enter");
    await expect(host.locator(`#${question}-sheet`)).toBeHidden();
    await host.waitForFunction(() => !history.state?.sheet);
  }
});

test("a changed filter and a new album are read out", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Say it", photos: 2 });
  addPhoto(id, "Ana");
  await host.goto(path);
  const filterButton = host.locator("#filter-btn");
  await filterButton.click();
  await host.locator("#filter-sheet").getByLabel("Ana").check();
  await expect(readOut(host, "1 photo by Ana, newest first")).toHaveCount(1);
  await host.getByRole("button", { name: "Remove filter: photos by Ana" }).focus();
  await host.keyboard.press("Enter");
  await expect(readOut(host, "3 photos, newest first")).toHaveCount(1);
  await expect(filterButton).toBeFocused();

  await filterButton.click();
  await host.getByRole("button", { name: "New album" }).click();
  await host.locator("#album-name-input").fill("Dancing");
  await host.keyboard.press("Enter");
  await expect(readOut(host, "Album Dancing created")).toHaveCount(1);
});
