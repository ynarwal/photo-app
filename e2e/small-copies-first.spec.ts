import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "./test";
import { joinAs } from "./join";
import { BASE_URL, SPLIT_SERVER, SPLIT_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function createEvent(name: string, server?: number): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('split-${RUN}@example.com', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
    server,
  );
  return token;
}

function awaitingOriginals(token: string): number {
  const sql = `SELECT COUNT(*) AS n FROM photos p JOIN events e ON e.id = p.event_id WHERE e.share_token = '${token}' AND p.awaiting_original = 1`;
  return JSON.parse(runSql(sql, SPLIT_SERVER))[0].results[0].n;
}

function photoCount(token: string): number {
  const sql = `SELECT COUNT(*) AS n FROM photos p JOIN events e ON e.id = p.event_id WHERE e.share_token = '${token}'`;
  return JSON.parse(runSql(sql, SPLIT_SERVER))[0].results[0].n;
}

function photoFiles(count: number) {
  return Array.from({ length: count }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
}

// Counts the photo posts that carried an original, and those that didn't.
async function watchPhotoPosts(page: Page) {
  const posts = { whole: 0, small: 0, originals: 0 };
  await page.route("**/photos", (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      const hasOriginal = (request.postDataBuffer()?.toString("latin1") ?? "").includes('name="original"');
      if (hasOriginal) posts.whole++;
      else posts.small++;
    }
    return route.continue();
  });
  return posts;
}

function recordsAwaitingOriginal(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open("photo-app-unsent", 1);
        open.onsuccess = () => {
          const all = open.result.transaction("unsent").objectStore("unsent").getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(all.result.filter((record: { photoId?: unknown }) => typeof record.photoId === "string").length);
          };
        };
      }),
  );
}

test.describe("with the event splitting uploads", () => {
  test.use({ baseURL: SPLIT_URL });

  test("every picked photo shows in the grid before any original goes, and the originals follow", async ({ page }) => {
    const token = createEvent("Split", SPLIT_SERVER);
    const posts = await watchPhotoPosts(page);
    const held: Route[] = [];
    let isReleased = false;
    await page.route("**/photos/*/original", (route) => {
      posts.originals++;
      if (isReleased) return route.continue();
      held.push(route);
    });
    await page.goto(`/e/${token}`);
    await expect(page.locator("#pick")).toHaveAttribute("data-split", "1");
    await joinAs(page, `Sam ${RUN}`);
    await page.locator("#pick").setInputFiles(photoFiles(3));

    await expect(page.locator("#grid figure")).toHaveCount(3, { timeout: 30_000 });
    await expect(page.locator("#status")).toHaveText("Sending full-size copies (3 left)");
    expect(awaitingOriginals(token)).toBe(3);
    expect(posts).toMatchObject({ whole: 0, small: 3 });

    await expect.poll(() => held.length).toBeGreaterThan(0);
    isReleased = true;
    for (const route of held) await route.continue();

    await expect(page.locator("#status")).toHaveText("All 3 uploaded", { timeout: 30_000 });
    expect(awaitingOriginals(token)).toBe(0);
    expect(posts.originals).toBe(3);
    await expect.poll(() => recordsAwaitingOriginal(page)).toBe(0);
  });

  test("after a reload partway through, only the missing originals are sent", async ({ page }) => {
    const token = createEvent("Resume", SPLIT_SERVER);
    // One route for the whole test, so no original slips through between unrouting and routing again.
    let isHolding = true;
    let originalsAfterReload = 0;
    await page.route("**/photos/*/original", (route) => {
      if (isHolding) return;
      originalsAfterReload++;
      return route.continue();
    });
    await page.goto(`/e/${token}`);
    await joinAs(page, `Ria ${RUN}`);
    await page.locator("#pick").setInputFiles(photoFiles(2));
    await expect(page.locator("#grid figure")).toHaveCount(2, { timeout: 30_000 });
    await expect.poll(() => recordsAwaitingOriginal(page)).toBe(2);

    const posts = await watchPhotoPosts(page);
    let known = 0;
    await page.route("**/photos/known", (route) => {
      known++;
      return route.continue();
    });
    isHolding = false;
    await page.reload();

    await expect.poll(() => awaitingOriginals(token), { timeout: 30_000 }).toBe(0);
    await expect.poll(() => recordsAwaitingOriginal(page)).toBe(0);
    expect(posts).toEqual({ whole: 0, small: 0, originals: 0 });
    expect(originalsAfterReload).toBe(2);
    expect(known).toBe(0);
    expect(photoCount(token)).toBe(2);
    await expect(page.locator("#grid figure")).toHaveCount(2);
    await expect(page.locator("#grid .uploading")).toHaveCount(0);
  });
});

// Holds every original the phone sends until the returned release is called. Reads of the full size go through.
async function holdOriginals(page: Page): Promise<() => Promise<void>> {
  const held: Route[] = [];
  let isReleased = false;
  await page.route("**/photos/*/original", (route) => {
    const isSend = route.request().method() === "POST";
    if (!isSend || isReleased) return route.continue();
    held.push(route);
  });
  return async () => {
    isReleased = true;
    for (const route of held) await route.continue();
  };
}

// Without a share sheet, Save and select mode download files, which suits a test.
async function withoutShareSheet(page: Page) {
  await page.addInitScript(() => {
    navigator.canShare = undefined as never;
  });
}

async function downloadedBytes(page: Page, click: () => Promise<void>): Promise<Buffer> {
  const [download] = await Promise.all([page.waitForEvent("download"), click()]);
  return readFileSync((await download.path())!);
}

test.describe("full size while the original is on its way", () => {
  test.use({ baseURL: SPLIT_URL });

  test("Save and select-mode download say the full size is still arriving, then work once it has", async ({ page }) => {
    const token = createEvent("Arriving", SPLIT_SERVER);
    await withoutShareSheet(page);
    const release = await holdOriginals(page);
    const downloads: string[] = [];
    page.on("download", (download) => downloads.push(download.url()));
    await page.goto(`/e/${token}`);
    await joinAs(page, `Ada ${RUN}`);
    const [file] = photoFiles(1);
    await page.locator("#pick").setInputFiles([file!]);
    await expect(page.locator("#grid figure button.open")).toHaveCount(1, { timeout: 30_000 });
    expect(awaitingOriginals(token)).toBe(1);

    await page.locator("button.open").click();
    await page.locator("#download").click();
    await expect(page.locator("#toast")).toHaveText("Full size still arriving.");
    await page.locator("#close").click();

    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.locator("button.open").click();
    await page.locator("#toast").evaluate((toast) => {
      toast.hidePopover();
      toast.textContent = "";
    });
    await page.locator("#selected-download").click();
    await expect(page.locator("#toast")).toBeVisible();
    await expect(page.locator("#toast")).toHaveText("Full size still arriving.");
    expect(downloads).toEqual([]);

    await release();
    await expect(page.locator("#status")).toHaveText("All 1 uploaded", { timeout: 30_000 });
    expect(awaitingOriginals(token)).toBe(0);

    const zip = await downloadedBytes(page, () => page.locator("#selected-download").click());
    expect(zip.readUInt16LE(zip.length - 22 + 10)).toBe(1);
    await page.locator("#select-cancel").click();
    await page.locator("button.open").click();
    const saved = await downloadedBytes(page, () => page.locator("#download").click());
    expect(saved.equals(file!.buffer)).toBe(true);
  });

  test("after a reload partway through, the original is sent and full-size download works", async ({ page }) => {
    const token = createEvent("Reload", SPLIT_SERVER);
    await withoutShareSheet(page);
    await holdOriginals(page);
    await page.goto(`/e/${token}`);
    await joinAs(page, `Ivo ${RUN}`);
    const [file] = photoFiles(1);
    await page.locator("#pick").setInputFiles([file!]);
    await expect(page.locator("#grid figure button.open")).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => recordsAwaitingOriginal(page)).toBe(1);

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.reload();
    await expect.poll(() => awaitingOriginals(token), { timeout: 30_000 }).toBe(0);
    expect(photoCount(token)).toBe(1);

    await page.locator("button.open").click();
    const saved = await downloadedBytes(page, () => page.locator("#download").click());
    expect(saved.equals(file!.buffer)).toBe(true);
  });

  test("a second guest who sends the same file delivers the original of the first guest's photo", async ({ browser, page }) => {
    const token = createEvent("Twice", SPLIT_SERVER);
    const [file] = photoFiles(1);
    await holdOriginals(page);
    await page.goto(`/e/${token}`);
    await joinAs(page, `Una ${RUN}`);
    await page.locator("#pick").setInputFiles([file!]);
    await expect(page.locator("#grid figure button.open")).toHaveCount(1, { timeout: 30_000 });
    expect(awaitingOriginals(token)).toBe(1);

    const second = await (await browser.newContext({ baseURL: SPLIT_URL })).newPage();
    await second.goto(`/e/${token}`);
    await joinAs(second, `Leo ${RUN}`);
    await second.locator("#pick").setInputFiles([file!]);
    await expect(second.locator("#status")).toHaveText("All 1 uploaded", { timeout: 30_000 });

    expect(awaitingOriginals(token)).toBe(0);
    expect(photoCount(token)).toBe(1);
    const id = await page.locator("button.open").getAttribute("data-id");
    const original = await page.request.get(`/e/${token}/photos/${id}/original`);
    expect(original.status()).toBe(200);
    expect((await original.body()).equals(file!.buffer)).toBe(true);
  });
});

test.describe("with the flag off", () => {
  test.use({ baseURL: BASE_URL });

  test("a photo goes whole in one post, as before", async ({ page }) => {
    const token = createEvent("Whole");
    const posts = await watchPhotoPosts(page);
    await page.route("**/photos/*/original", (route) => {
      posts.originals++;
      return route.continue();
    });
    await page.goto(`/e/${token}`);
    await expect(page.locator("#pick")).not.toHaveAttribute("data-split", /.*/);
    await joinAs(page, `Wes ${RUN}`);
    await page.locator("#pick").setInputFiles(photoFiles(1));
    await expect(page.locator("#status")).toHaveText("All 1 uploaded", { timeout: 30_000 });
    expect(posts).toEqual({ whole: 1, small: 0, originals: 0 });
  });
});
