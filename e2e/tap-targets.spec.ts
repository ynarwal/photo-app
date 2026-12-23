import { randomBytes } from "node:crypto";
import { type Browser, expect, type Page, test } from "./test";
import { addClip, createPaidEvent, signedInHost } from "./clips";
import { goToHostPage } from "./host-pages";
import { joinAs } from "./join";
import { type KnownException, tapProblems } from "./tap-target-rules";
import { measureControls } from "./tap-targets";
import { distinct, runSql } from "./worker";

// Opens every page, sheet and viewer state, and fails on a button or link that a finger can't hit or a screen reader can't name.

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

// A control that may stay smaller than 44px, with the reason. Prefer making it bigger.
const KNOWN: KnownException[] = [];

const SIZES = {
  "a phone": { width: 375, height: 690, isTouch: true },
  "a phone on its side": { width: 740, height: 360, isTouch: true },
  "a small computer window": { width: 900, height: 700, isTouch: false },
  "a computer": { width: 1280, height: 800, isTouch: false },
};
type Size = (typeof SIZES)[keyof typeof SIZES];

type Party = { path: string; host: Page; guest: Page; hostPage: string };

async function makeParty(browser: Browser, name: string, size: Size): Promise<Party> {
  const host = await signedInHost(browser, `taps-${name}-${RUN}@example.com`);
  const path = await createPaidEvent(host, `Taps ${name} ${RUN}`);
  const hostPage = new URL(host.url()).pathname;
  const token = path.split("/").pop()!;
  const inFiveDays = Date.now() + 5 * 86_400_000;
  runSql(`UPDATE events SET welcome_note = 'Add everything you take', welcome_signature = 'Ana', expires_at = ${inFiveDays} WHERE share_token = '${token}'`);
  runSql(`INSERT INTO albums (event_id, name, created_at) SELECT id, 'Ceremony', 0 FROM events WHERE share_token = '${token}'`);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(path);
  await joinAs(guest, "Alma");
  await addClip(guest, path);
  await guest.goto(path);
  await guest.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(guest.locator("#grid figure:not(.uploading) button.open")).toHaveCount(2);
  return { path, hostPage, host: await onDevice(browser, host, size), guest: await onDevice(browser, guest, size) };
}

// The same person on the device being checked: only a real computer has a mouse and no touch screen.
async function onDevice(browser: Browser, page: Page, { width, height, isTouch }: Size): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: isTouch, isMobile: isTouch });
  await context.addCookies(await page.context().cookies());
  return context.newPage();
}

async function expectTappable(page: Page, root: string, state: string, { isTouch }: Size): Promise<void> {
  const controls = await page.evaluate(measureControls, root);
  expect(tapProblems(controls, { isTouch, known: KNOWN }), state).toEqual([]);
}

// Opened by script, so a sheet added later is checked without a line here.
async function expectEverySheetTappable(page: Page, place: "outside the viewer" | "in the viewer", state: string, size: Size): Promise<void> {
  const ids = await page.locator("dialog.sheet, #delete-sheet").evaluateAll((all, wanted) => {
    const isWanted = (sheet: Element) => (sheet.closest("#viewer") !== null) === (wanted === "in the viewer");
    return all.filter(isWanted).map((sheet) => sheet.id);
  }, place);
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) {
    const sheet = page.locator(`#${id}`);
    await sheet.evaluate((el) => (el as HTMLDialogElement).showModal());
    await expect(sheet).toBeVisible();
    await expectTappable(page, `#${id}`, `${id} on ${state}`, size);
    await sheet.evaluate((el) => (el as HTMLDialogElement).close());
    await expect(sheet).toBeHidden();
    await page.waitForFunction(() => !history.state?.sheet);
  }
}

async function walkEventPage(page: Page, path: string, who: string, size: Size): Promise<void> {
  await page.goto(path);
  await expect(page.locator("#grid button.open")).toHaveCount(2);
  expect((await page.evaluate(measureControls, "body")).length).toBeGreaterThan(5);
  await expectTappable(page, "body", `the event page for ${who}`, size);
  await expectEverySheetTappable(page, "outside the viewer", `the event page for ${who}`, size);

  await page.locator("#select-toggle").click();
  await page.locator("#grid button.open").first().click();
  await expectTappable(page, "body", `selecting for ${who}`, size);
  await page.goto(`${path}?sort=oldest&by=Alma`);
  await expect(page.locator("#chips .chip")).toHaveCount(2);
  await expectTappable(page, "body", `a sorted and filtered page for ${who}`, size);
}

async function walkViewer(page: Page, path: string, who: string, size: Size): Promise<void> {
  await page.goto(path);
  await page.locator("#grid button.open:not([data-clip])").click();
  await expect(page.locator("#next")).toBeVisible();
  await expectTappable(page, "#viewer", `a photo for ${who}`, size);
  const isPanelBesideThePhoto = size.width >= 900;
  if (!isPanelBesideThePhoto) {
    await page.locator("#comments-btn").click();
    await expect(page.locator("#comments-panel")).toBeVisible();
    await expectTappable(page, "#comments-panel", `the comments for ${who}`, size);
    await page.getByRole("button", { name: "Close comments" }).click();
  }
  await expectEverySheetTappable(page, "in the viewer", `a photo for ${who}`, size);

  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#video-stopped")).toBeVisible();
  await expect(page.locator("#prev")).toBeVisible();
  await expectTappable(page, "#viewer", `a stopped video for ${who}`, size);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator("#video-stopped")).toBeHidden();
  await expectTappable(page, "#viewer", `a playing video for ${who}`, size);

  await page.route("**/clip", (route) => route.fulfill({ status: 200, contentType: "video/mp4", body: "not a video" }));
  await page.goto(path);
  await page.locator("#grid button.open[data-clip]").click();
  await expect(page.locator("#video-failed")).toBeVisible();
  await expectTappable(page, "#viewer", `a video that won't play for ${who}`, size);
  await page.unroute("**/clip");
}

for (const [device, size] of Object.entries(SIZES)) {
  test(`every button and link a guest sees on ${device} has a name and takes a tap`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { guest, path } = await makeParty(browser, `guest-${size.width}`, size);
    await walkEventPage(guest, path, "a guest", size);
    await walkViewer(guest, path, "a guest", size);
  });

  test(`every button and link a host sees on ${device} has a name and takes a tap`, async ({ browser }) => {
    test.setTimeout(180_000);
    const { host, path, hostPage } = await makeParty(browser, `host-${size.width}`, size);
    await walkEventPage(host, path, "a host", size);
    await walkViewer(host, path, "a host", size);
    await host.goto(hostPage);
    for (const name of ["Share", "Look", "Settings", "Stats"] as const) {
      await goToHostPage(host, name);
      await expectTappable(host, "body", `the host's ${name} page`, size);
      const sheets = await host.locator("dialog.sheet").count();
      if (sheets > 0) await expectEverySheetTappable(host, "outside the viewer", `the host's ${name} page`, size);
    }
  });
}

test("a pressed tab and a pressed chip show a tint until the finger lifts", async ({ browser }) => {
  const { guest, path } = await makeParty(browser, "tint", SIZES["a phone"]);
  await guest.goto(`${path}?sort=oldest`);
  for (const control of [guest.locator("#tabs .tab[aria-pressed=false]").first(), guest.locator("#chips .chip")]) {
    const background = () => control.evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(control).toBeVisible();
    const box = (await control.boundingBox())!;
    const before = await background();
    await guest.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await guest.mouse.down();
    await expect.poll(background).not.toBe(before);
    // Lifting somewhere else lets go without choosing it.
    await guest.mouse.move(box.x + box.width / 2, box.y + 300);
    await guest.mouse.up();
    await expect.poll(background).toBe(before);
  }
});

test("a tap that just misses a button in a guest's sheet keeps it open, and a tap on the dimmed page closes it", async ({ browser }) => {
  const { guest, path } = await makeParty(browser, "miss", SIZES["a phone"]);
  await guest.goto(path);
  await guest.locator("#filter-btn").click();
  const sheet = guest.locator("#filter-sheet");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  const besideTheContent = { x: box.x + 4, y: box.y + box.height / 2 };
  const hit = await guest.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, besideTheContent);
  expect(hit).toBe("filter-sheet");
  await guest.touchscreen.tap(besideTheContent.x, besideTheContent.y);
  await expect(sheet).toBeVisible();
  await guest.touchscreen.tap(box.x + box.width / 2, box.y / 2);
  await expect(sheet).toBeHidden();
});
