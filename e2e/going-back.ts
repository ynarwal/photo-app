import { randomBytes } from "node:crypto";
import { addPhotosToEvent, hostEvent, type HostEvent } from "./host-event";
import { joinAs } from "./join";
import { expect, type Browser, type Page } from "./test";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const OTHERS_PHOTOS = 5;
const DEEP_PHOTOS = 300;

export function changeLink(eventId: number): string {
  const token = randomBytes(16).toString("hex");
  runSql(`UPDATE events SET share_token = '${token}' WHERE id = ${eventId}`);
  return token;
}

export async function expectOnlyLink(host: Page, token: string) {
  await expect(host.locator(".copy")).toHaveAttribute("data-link", new RegExp(`/e/${token}$`));
  await expect(host.locator("#qr-sheet .link")).toHaveAttribute("data-link", new RegExp(`/e/${token}$`));
}

export async function hostGoesBackAfterLinkChanged(browser: Browser) {
  const { host, id }: HostEvent = await hostEvent(browser, { name: "Changed link" });
  await host.goto("/host");
  await host.goto(`/host/events/${id}`);
  await host.getByRole("navigation", { name: "Event pages" }).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(host).toHaveURL(/\/settings$/);
  const token = changeLink(id);

  await host.goBack();
  await expectOnlyLink(host, token);
  await host.goBack();
  await expect(host.locator(".copy-row")).toHaveAttribute("data-link", new RegExp(`/e/${token}$`));
}

async function addPhotos(page: Page, count: number) {
  await page.locator("#pick").setInputFiles(Array.from({ length: count }, (_, i) => ({ name: `${i}.png`, mimeType: "image/png", buffer: distinct(PNG) })));
}

async function expectOwnPhotos(page: Page, count: number) {
  await expect(page.locator("#grid button.open")).toHaveCount(OTHERS_PHOTOS + count);
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
  await expect(page.locator("#me-count")).toHaveText(String(count));
  await expect(page.locator("#me-count")).toBeVisible();
  await expect(page.locator("#me-name")).toHaveText("Mia");
  await expect(page.getByRole("button", { name: `Change your name, now Mia, ${count} photos added` })).toBeVisible();
}

// Goes back twice, because the browser may also keep what the page fetched the first time.
export async function guestGoesBackAfterAdding(browser: Browser) {
  const { path } = await hostEvent(browser, { name: "Back to my photos" });
  addPhotosToEvent(path, OTHERS_PHOTOS);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(path);
  await joinAs(guest, "Mia");
  for (const count of [2, 4]) {
    await addPhotos(guest, 2);
    await expectOwnPhotos(guest, count);
    await guest.goto(`${path}/slideshow`);
    await guest.goBack();
    await expectOwnPhotos(guest, count);
  }
}

export async function guestGoesBackToTheirPlace(browser: Browser) {
  const { path } = await hostEvent(browser, { name: "Back to my place" });
  addPhotosToEvent(path, DEEP_PHOTOS);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(path);
  await expect(async () => {
    await guest.locator("#grid-end").scrollIntoViewIfNeeded();
    await expect(guest.locator("#grid figure")).toHaveCount(DEEP_PHOTOS, { timeout: 1000 });
  }).toPass();
  await guest.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2));
  const place = await guest.evaluate(() => Math.round(scrollY));
  await guest.goto(`${path}/slideshow`);

  await guest.goBack();
  await expect.poll(() => guest.evaluate(() => Math.round(scrollY))).toBe(place);
  await expect(guest.locator("body")).not.toHaveClass(/switching/);
  expect(await guest.evaluate(() => Math.round(scrollY))).toBe(place);

  await guest.goto(`${path}/slideshow`);
  await guest.context().setOffline(true);
  await guest.goBack();
  await expect(guest.locator("#grid figure").first()).toBeVisible();
  await expect(guest.locator("#toast")).toBeHidden();
}

export async function hostGoesBackToUnsavedWords(browser: Browser) {
  const { host, id } = await hostEvent(browser, { name: "Unsaved words" });
  await host.goto(`/host/events/${id}/guest-page`);
  await host.locator('[data-sheet="welcome-sheet"]').first().click();
  await host.locator("#welcome-sheet textarea").fill("Not saved yet");
  await host.goto("/host");
  await host.goBack();
  await expect(host.locator("#welcome-sheet textarea")).toHaveValue("Not saved yet");
}

// The answer takes far longer than the page, as it does on a weak signal.
export async function guestGoesBackOnWeakSignal(browser: Browser) {
  const { path } = await hostEvent(browser, { name: "Back on a weak signal" });
  addPhotosToEvent(path, DEEP_PHOTOS);
  const guest = await (await browser.newContext()).newPage();
  // Not page.route, which turns off the cache that Back reads.
  await guest.addInitScript(() => {
    const send = window.fetch;
    const answered = new Promise((resolve) => addEventListener("answer-now", resolve));
    window.fetch = async (input, init) => {
      const isGrid = String(input).includes("fragment=1") && !String(input).includes("after=");
      if (isGrid) await answered;
      return send(input, init);
    };
  });
  await guest.goto(path);
  await guest.evaluate(() => scrollTo(0, 1200));
  await guest.goto(`${path}/slideshow`);

  await guest.goBack();
  await expect.poll(() => guest.evaluate(() => Math.round(scrollY))).toBe(1200);
  await guest.evaluate(() => scrollTo(0, 1500));
  await expect(guest.locator("body")).toHaveClass(/switching/);
  await guest.evaluate(() => dispatchEvent(new Event("answer-now")));
  await expect(guest.locator("body")).not.toHaveClass(/switching/);
  await expect.poll(() => guest.evaluate(() => Math.round(scrollY))).toBe(1500);
}

// Sends the page a second "load" as the guest leaves, because on a busy phone the first can come that late.
export async function guestLeavesAsThePageLoads(browser: Browser) {
  const { path } = await hostEvent(browser, { name: "Gone already" });
  const guest = await (await browser.newContext()).newPage();
  await guest.addInitScript(() => addEventListener("pagehide", () => dispatchEvent(new Event("load"))));
  await guest.goto(path);
  await guest.goto(`${path}/slideshow`);
  await guest.goBack();
  await expect(guest.locator("#pick")).toBeAttached();
}
