import { randomBytes } from "node:crypto";
import { CLIP_TIMEOUT_MS, clipFile, isClipStart, openAsGuest } from "./clip-journey";
import { joinAs } from "./join";
import { expect, test, type BrowserContext, type Page } from "./test";
import { distinct, HTTP_SERVER, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const UPLOADS = "**/photos";

type Server = "refuses" | "unreachable" | "slow" | "answers";

function createEvent(): string {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('tabs@example.com', 'Two tabs', '2027-01-15', '${token}', ${Date.now()})`);
  return `/e/${token}`;
}

function photosIn(path: string): number {
  const [rows] = JSON.parse(runSql(`SELECT COUNT(*) AS n FROM photos WHERE event_id = (SELECT id FROM events WHERE share_token = '${path.replace("/e/", "")}')`)) as { results: { n: number }[] }[];
  return rows!.results[0]!.n;
}

// How the server treats uploads from every tab, and how many it was sent since.
async function serverThat(context: BrowserContext, server: Server): Promise<() => number> {
  let sent = 0;
  await context.unroute(UPLOADS);
  await context.route(UPLOADS, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent++;
    if (server === "refuses") return route.fulfill({ status: 400, body: "Not allowed" });
    if (server === "unreachable") return route.abort();
    if (server === "slow") await new Promise((resolve) => setTimeout(resolve, 1500));
    return route.continue().catch(() => {});
  });
  return () => sent;
}

const tiles = (page: Page, state = "") => page.locator(state ? `#grid .uploading[data-state="${state}"]` : "#grid .uploading");

async function pickPhotos(page: Page, path: string, count: number): Promise<void> {
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(Array.from({ length: count }, (_, i) => ({ name: `${i}.png`, mimeType: "image/png", buffer: distinct(PNG) })));
}

async function openTab(context: BrowserContext, path: string): Promise<Page> {
  const tab = await context.newPage();
  await tab.goto(path);
  return tab;
}

async function removeOne(page: Page): Promise<void> {
  await tiles(page, "failed").first().locator("button.local").click();
  await page.locator("#unsent-remove").click();
}

async function tryAgain(page: Page): Promise<void> {
  await tiles(page, "failed").first().locator("button.local").click();
  await page.locator("#unsent-retry").click();
}

for (const hasLocks of [true, false]) {
  test(`a photo removed in one tab is never sent by the other, in a browser ${hasLocks ? "with" : "without"} locks`, async ({ page, context }) => {
    if (!hasLocks) await context.addInitScript(() => delete (Navigator.prototype as Partial<Navigator>).locks);
    const path = createEvent();
    await serverThat(context, "refuses");
    await pickPhotos(page, path, 1);
    await expect(tiles(page, "failed")).toHaveCount(1);
    const other = await openTab(context, path);
    await expect(tiles(other, "failed")).toHaveCount(1);

    await removeOne(page);
    await expect(tiles(page)).toHaveCount(0);
    const sent = await serverThat(context, "answers");
    await tryAgain(other);
    await expect(tiles(other)).toHaveCount(0);
    expect(sent()).toBe(0);
    expect(photosIn(path)).toBe(0);
  });
}

test("photos kept from an earlier visit are sent once when two tabs open together", async ({ page, context }) => {
  const path = createEvent();
  await serverThat(context, "unreachable");
  await pickPhotos(page, path, 4);
  await expect(tiles(page, "retrying")).toHaveCount(4);
  await page.close();

  const sent = await serverThat(context, "slow");
  const tabs = await Promise.all([openTab(context, path), openTab(context, path)]);
  for (const tab of tabs) await expect(tiles(tab)).toHaveCount(0, { timeout: 20_000 });
  expect(sent()).toBe(4);
  for (const tab of tabs) {
    const newPhotos = tab.locator("#new-photos");
    await expect(async () => {
      if (await newPhotos.isVisible()) await newPhotos.click();
      await expect(tab.locator("#grid button.open")).toHaveCount(4, { timeout: 500 });
    }).toPass({ timeout: 15_000 });
  }
  expect(photosIn(path)).toBe(4);
});

test("when the tab that is sending closes, the other sends the photo at once", async ({ page, context }) => {
  const path = createEvent();
  await serverThat(context, "refuses");
  await pickPhotos(page, path, 1);
  await expect(tiles(page, "failed")).toHaveCount(1);
  const other = await openTab(context, path);
  await expect(tiles(other, "failed")).toHaveCount(1);

  const sent = await serverThat(context, "slow");
  await tryAgain(page);
  await expect.poll(sent).toBe(1);
  await tryAgain(other);
  await expect(tiles(other, "uploading")).toHaveCount(1);
  expect(sent()).toBe(1);
  await page.close({ runBeforeUnload: false });
  await expect(tiles(other)).toHaveCount(0);
  await expect(other.locator("#grid button.open")).toHaveCount(1);
  expect(photosIn(path)).toBe(1);
});

test("a tab the phone put to sleep while sending doesn't hold a photo back for long", async ({ page, context }) => {
  const path = createEvent();
  await serverThat(context, "refuses");
  await pickPhotos(page, path, 1);
  await expect(tiles(page, "failed")).toHaveCount(1);
  await page.evaluate(async () => {
    const [{ name }] = await new Promise<{ name: string }[]>((resolve) => {
      const seen: { name: string }[] = [];
      const request = navigator.locks.request.bind(navigator.locks) as (...args: unknown[]) => Promise<unknown>;
      navigator.locks.request = ((...args: unknown[]) => {
        seen.push({ name: String(args[0]) });
        resolve(seen);
        return request(...args);
      }) as typeof navigator.locks.request;
      document.querySelector<HTMLElement>("#status button")!.click();
    }) as [{ name: string }];
    navigator.locks.request(name, () => new Promise(() => {})).catch(() => {});
  });
  await expect(tiles(page, "failed")).toHaveCount(1);

  const other = await context.newPage();
  await other.clock.install();
  await serverThat(context, "answers");
  await other.goto(path);
  await expect(tiles(other, "uploading")).toHaveCount(1);
  await other.clock.fastForward(29_000);
  await expect(tiles(other, "uploading")).toHaveCount(1);
  expect(photosIn(path)).toBe(0);
  await other.clock.fastForward(2_000);
  await expect(tiles(other)).toHaveCount(0);
  expect(photosIn(path)).toBe(1);
});

test("Remove waits while another tab is sending the photo, and says so", async ({ page, context }) => {
  const path = createEvent();
  await serverThat(context, "refuses");
  await pickPhotos(page, path, 1);
  await expect(tiles(page, "failed")).toHaveCount(1);
  const other = await openTab(context, path);
  await expect(tiles(other, "failed")).toHaveCount(1);

  const sent = await serverThat(context, "slow");
  await tryAgain(other);
  await expect.poll(sent).toBe(1);
  await removeOne(page);
  await expect(page.locator("#toast-message")).toHaveText("Another tab is adding this right now. You can delete it once it’s in the album.");
  await expect(tiles(page, "failed")).toHaveCount(1);
  await expect(other.locator("#grid button.open")).toHaveCount(1);

  await page.locator("#unsent-remove").click();
  await expect(tiles(page)).toHaveCount(0);
  await expect(page.locator("#toast-message")).toHaveText("This was already added or removed in another tab.");
  expect(photosIn(path)).toBe(1);
});

test("a photo is still sent when the browser can no longer look up what it kept", async ({ page, context }) => {
  const path = createEvent();
  await serverThat(context, "refuses");
  await pickPhotos(page, path, 1);
  await expect(tiles(page, "failed")).toHaveCount(1);
  await page.evaluate(() => {
    IDBDatabase.prototype.transaction = () => {
      throw new DOMException("The database connection is closing.", "InvalidStateError");
    };
  });
  await serverThat(context, "answers");
  await tryAgain(page);
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  expect(photosIn(path)).toBe(1);
});

test("a video is sent by one tab, and never once the other removed it", async ({ page, context }) => {
  test.setTimeout(CLIP_TIMEOUT_MS);
  let started = 0;
  context.on("request", (request) => {
    if (isClipStart(request)) started++;
  });
  const isFinish = (url: URL) => /\/clips\/[^/]+$/.test(url.pathname);
  await context.route(isFinish, (route) => route.fulfill({ status: 400, body: "Not allowed" }));
  await openAsGuest(page, HTTP_SERVER);
  await page.locator("#pick").setInputFiles(clipFile("silent.mp4", "VID_1.mp4", "video/mp4"));
  await expect(tiles(page, "failed")).toHaveCount(1, { timeout: 60_000 });
  const other = await openTab(context, page.url());
  await expect(tiles(other, "failed")).toHaveCount(1, { timeout: 60_000 });

  await removeOne(page);
  await expect(tiles(page)).toHaveCount(0);
  await context.unroute(isFinish);
  started = 0;
  await tryAgain(other);
  await expect(tiles(other)).toHaveCount(0, { timeout: 60_000 });
  expect(started).toBe(0);
});

test("a video kept from an earlier visit is sent once when two tabs open together", async ({ page, context }) => {
  test.setTimeout(CLIP_TIMEOUT_MS);
  const firstPart = "**/clips/*/original/1";
  await context.route(firstPart, (route) => route.abort());
  await openAsGuest(page, HTTP_SERVER);
  const path = page.url();
  const trying = page.waitForRequest(firstPart);
  await page.locator("#pick").setInputFiles(clipFile("silent.mp4", "VID_1.mp4", "video/mp4"));
  await trying;
  await page.close();
  await context.unroute(firstPart);

  let started = 0;
  context.on("request", (request) => {
    if (isClipStart(request)) started++;
  });
  const tabs = await Promise.all([openTab(context, path), openTab(context, path)]);
  for (const tab of tabs) await expect(tiles(tab)).toHaveCount(0, { timeout: 60_000 });
  expect(started).toBe(1);
});

for (const isReopened of [false, true]) {
  test(`photos are still sent after the browser clears its storage under an open page${isReopened ? ", and another tab has opened since" : ""}`, async ({ page, context }) => {
    const path = createEvent();
    await serverThat(context, "refuses");
    await pickPhotos(page, path, 2);
    await expect(tiles(page, "failed")).toHaveCount(2);
    const other = await openTab(context, path);
    await expect(tiles(other, "failed")).toHaveCount(2);

    const browser = await context.newCDPSession(page);
    await browser.send("Storage.clearDataForOrigin", { origin: new URL(page.url()).origin, storageTypes: "indexeddb" });
    if (isReopened) await expect(tiles(await openTab(context, path))).toHaveCount(0);
    const keptNow = await page.evaluate(async () => (await indexedDB.databases()).length);
    expect(keptNow).toBe(isReopened ? 2 : 0);

    await serverThat(context, "answers");
    await page.locator("#status button").click();
    await expect(page.locator("#grid button.open")).toHaveCount(2);
    expect(photosIn(path)).toBe(2);
  });
}
