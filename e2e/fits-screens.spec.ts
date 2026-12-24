import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "./test";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const CHECK_MS = 15_000;
const LANDSCAPE_PHONE = { width: 844, height: 390 };
const PORTRAIT_PHONE_WITH_KEYBOARD = { width: 412, height: 380 };

function createEvent(name: string): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('fits-${RUN}@example.com', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  return `/e/${token}`;
}

async function addPhotos(page: Page, path: string, who: string, count: number) {
  await page.goto(path);
  await joinAs(page, who);
  const before = await page.locator("#grid button.open").count();
  const files = Array.from({ length: count }, (_, i) => ({ name: `${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("#grid button.open")).toHaveCount(before + count);
}

async function box(locator: Locator) {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { left: x, top: y, right: x + width, bottom: y + height, width, height };
}

async function makeScrollable(page: Page) {
  await page.addStyleTag({ content: "main { min-height: 4000px; }" });
}

async function openSlideshow(browser: Browser, path: string, viewport: { width: number; height: number }): Promise<Page> {
  const context = await browser.newContext({ viewport });
  const show = await context.newPage();
  await show.goto(`${path}/slideshow`);
  await expect(show.locator("#stage img.on")).toHaveCount(1);
  return show;
}

test("the slideshow controls fit any screen and leave the join card alone", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const path = createEvent("Fits");
  await addPhotos(page, path, "Alma", 1);

  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 568, height: 320 }, LANDSCAPE_PHONE]) {
    const show = await openSlideshow(browser, path, viewport);
    const join = await box(show.locator("#join"));
    for (const control of await show.locator("#controls > *").all()) {
      const place = await box(control);
      expect(place.left).toBeGreaterThanOrEqual(0);
      expect(place.right).toBeLessThanOrEqual(viewport.width);
      expect(place.top).toBeGreaterThanOrEqual(0);
      const isClearOfJoin = place.bottom <= join.top || place.left >= join.right;
      expect(isClearOfJoin).toBe(true);
    }
    await show.context().close();
  }
});

test("Space does one thing in the slideshow", async ({ browser, page }) => {
  const path = createEvent("Space");
  await addPhotos(page, path, "Alma", 1);
  const show = await openSlideshow(browser, path, { width: 1280, height: 720 });
  const pause = show.locator("#pause");

  await show.keyboard.press("Space");
  await expect(pause).toHaveText("Play");
  await show.keyboard.press("Space");
  await expect(pause).toHaveText("Pause");

  await pause.focus();
  await show.keyboard.press("Space");
  await expect(pause).toHaveText("Play");
  await show.keyboard.press("Space");
  await expect(pause).toHaveText("Pause");
});

test("the new photos button stays in view, moves nothing and goes to the top", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const path = createEvent("InView");
  await page.clock.install();
  await addPhotos(page, path, "Alma", 1);
  await makeScrollable(page);
  const firstTile = page.locator("#grid figure").first();
  const tileBefore = await box(firstTile);

  const guest = await browser.newPage();
  await addPhotos(guest, path, "Cleo", 1);
  await page.clock.fastForward(CHECK_MS);
  const button = page.getByRole("status").getByRole("button", { name: "1 new photo" });
  await expect(button).toBeVisible({ timeout: 20_000 });

  expect((await box(firstTile)).top).toBe(tileBefore.top);
  expect((await box(button)).top).toBeGreaterThanOrEqual((await box(page.locator("#toolbar"))).bottom);

  await page.evaluate(() => scrollTo(0, 900));
  await expect(page.locator("#top")).toHaveClass("compact");
  await expect.poll(async () => (await box(button)).top - (await box(page.locator("#top"))).bottom).toBeGreaterThanOrEqual(0);
  await expect(button).toBeInViewport({ ratio: 1 });

  await button.click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator("#grid button.open")).toHaveCount(2);
  await expect(page.locator("#new-photos")).toBeHidden();
});

test("a phone on its side scrolls the header away and floats the add button", async ({ browser }) => {
  const path = createEvent("Landscape");
  const context = await browser.newContext({ viewport: LANDSCAPE_PHONE });
  const guest = await context.newPage();
  await addPhotos(guest, path, "Cleo", 1);
  await makeScrollable(guest);

  expect((await box(guest.locator("#bar"))).width).toBeLessThan(200);
  const add = await box(guest.getByRole("button", { name: "Add photos" }));
  const camera = await box(guest.getByRole("button", { name: "Take a photo" }));
  expect(LANDSCAPE_PHONE.width - add.right).toBeLessThanOrEqual(24);
  const words = await box(guest.locator("#add .add-label"));
  expect(words.top).toBeGreaterThanOrEqual(add.bottom);
  expect(LANDSCAPE_PHONE.height - words.bottom).toBeLessThanOrEqual(24);
  expect(camera.right).toBeLessThanOrEqual(add.left);
  await expect(guest.locator("#download-all")).toBeInViewport({ ratio: 1 });

  await guest.evaluate(() => scrollTo(0, 900));
  await expect(guest.locator("#top")).not.toBeInViewport();
  await expect(guest.locator("#top")).not.toHaveClass("compact");
  await context.close();
});

test("the floating add buttons cover nothing a guest can press on a phone on its side", async ({ browser }) => {
  const { id, path } = await hostEvent(browser, { name: "Sideways", photos: 1, settings: "welcome_note = 'Thank you all for coming'" });
  runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${id}, 'A selfie with the couple', ${Date.now()})`);
  const guest = await (await browser.newContext({ viewport: LANDSCAPE_PHONE, hasTouch: true })).newPage();
  await guest.goto(path);
  const camera = await box(guest.locator("#camera"));

  for (const name of ["Filter and sort", "Select", "Got it"]) {
    const control = await box(guest.getByRole("button", { name, exact: true }));
    expect(control.right, name).toBeLessThanOrEqual(camera.left);
  }
  await guest.locator("#guestbook-tab").click();
  const write = await box(guest.locator("#gb-write"));
  expect(write.right).toBeLessThanOrEqual(camera.left);
});

test("a keyboard open on an upright phone changes neither bar", async ({ browser }) => {
  const path = createEvent("Keyboard");
  const context = await browser.newContext({ viewport: LANDSCAPE_PHONE });
  const guest = await context.newPage();
  await addPhotos(guest, path, "Cleo", 1);
  await makeScrollable(guest);
  expect((await box(guest.locator("#bar"))).width).toBeLessThan(200);

  await guest.setViewportSize(PORTRAIT_PHONE_WITH_KEYBOARD);
  await guest.evaluate(() => scrollTo(0, 900));
  await expect(guest.locator("#top")).toHaveClass("compact");
  expect((await box(guest.locator("#top"))).top).toBe(0);
  expect((await box(guest.locator("#bar"))).width).toBe(PORTRAIT_PHONE_WITH_KEYBOARD.width);
  await context.close();
});

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("host pages fade from one to the next, but not back into themselves after a form", async ({ browser }) => {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'fits-${RUN}@example.com', ${Date.now() + 3600_000})`);
    createEvent("Fade");
    const context = await browser.newContext({ reducedMotion: "no-preference" });
    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    await context.addInitScript(() => {
      addEventListener("pagereveal", (event) => {
        const { viewTransition } = event as Event & { viewTransition: { ready: Promise<void> } | null };
        const record = (fade: string) => (document.documentElement.dataset.fade = fade);
        if (viewTransition) viewTransition.ready.then(() => record("ran"), () => record("skipped"));
      });
    });
    const host = await context.newPage();
    await host.goto("/host");
    await host.getByRole("link", { name: `Fade ${RUN}` }).first().click();
    await host.waitForURL(/\/host\/events\/\d+$/);
    await expect(host.locator("html")).toHaveAttribute("data-fade", "ran");

    await host.goto(`${new URL(host.url()).pathname}/cards`);
    await host.locator("form.kit-line").getByRole("button", { name: "Save" }).click();
    await host.waitForURL(/\/cards\?layout=/);
    await expect(host.locator("html")).toHaveAttribute("data-fade", "skipped");
    await context.close();
  });
});
