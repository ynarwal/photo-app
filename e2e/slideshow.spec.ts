import { createHash, randomBytes } from "node:crypto";
import { hostEvent } from "./host-event";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const POLL_MS = 20_000;
const SLIDE_MS = 6_000;
const CARD_MS = 8_000;

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = Date.now() + 60 * 60 * 1000;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${expiresAt})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

async function createEvent(host: Page, name: string): Promise<string> {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  // The slideshow comes with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${path.split("/").pop()}'`);
  return path;
}

async function addPhoto(guest: Page, path: string, who: string) {
  await guest.goto(path);
  if (!(await guest.evaluate(() => document.cookie.includes("guest_name=")))) {
    await joinAs(guest, who);
  }
  const before = await guest.locator("button.open").count();
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("button.open")).toHaveCount(before + 1);
}

test("slideshow shows photos, picks up new uploads and never shows another event", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const ana = await signedInHost(browser, `show-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `show-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Show A ${RUN}`);
  const benPath = await createEvent(ben, `Show B ${RUN}`);
  await addPhoto(page, benPath, "Bruno");
  await page.context().clearCookies();
  await addPhoto(page, anaPath, "Alma");

  await ana.clock.install();
  await ana.goto("/host");
  await ana.getByRole("link", { name: `Manage Show A ${RUN}` }).click();
  await ana.getByRole("button", { name: "Slideshow", exact: true }).click();
  await ana.getByRole("link", { name: "Start slideshow" }).click();
  await expect(ana).toHaveURL(`${anaPath}/slideshow`);

  const photoUrl = new RegExp(`^${anaPath}/photos/[0-9a-f-]{36}/display$`);
  const shown = ana.locator("#stage img.on");
  await expect(shown).toHaveAttribute("src", photoUrl);
  const first = await shown.getAttribute("src");

  await addPhoto(page, anaPath, "Alma");
  await ana.clock.fastForward(POLL_MS);
  // A new photo shows a slide after the one already preloaded, so each try moves on one slide.
  await expect(async () => {
    await ana.clock.fastForward(SLIDE_MS);
    expect(await shown.getAttribute("src")).not.toBe(first);
  }).toPass({ timeout: 60000 });
  await expect(shown).toHaveAttribute("src", photoUrl);
  expect(await ana.content()).not.toContain(benPath);

  const guest = await page.request.get(`${anaPath}/slideshow/photos`);
  expect(((await guest.json()) as { ids: string[] }).ids).toHaveLength(2);
  const other = await page.request.get(`${benPath}/slideshow/photos`);
  expect(((await other.json()) as { ids: string[] }).ids).toHaveLength(1);
});

test("an empty slideshow shows a waiting screen and switches to photos when one arrives", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const host = await signedInHost(browser, `show-wait-${RUN}@example.com`);
  const name = `Show Wait ${RUN}`;
  const path = await createEvent(host, name);

  await host.clock.install();
  await host.goto(`${path}/slideshow`);
  const waiting = host.locator("#empty");
  await expect(waiting).toBeVisible();
  await expect(waiting.locator(".name")).toHaveText(name);
  await expect(waiting.locator(".qr svg")).toBeVisible();
  await expect(waiting).toContainText("Be the first to add a photo");
  await expect(waiting).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await expect(waiting).toHaveCSS("border-top-width", "0px");

  await addPhoto(page, path, "Alma");
  await host.clock.fastForward(POLL_MS);
  await expect(waiting).toBeHidden({ timeout: 60_000 });
  await expect(host.locator("#stage img.on")).toHaveAttribute("src", /\/display$/);
});

test("the slideshow frame counter sits by the event name and goes up when a photo arrives", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const host = await signedInHost(browser, `show-count-${RUN}@example.com`);
  const path = await createEvent(host, `Show Count ${RUN}`);
  await addPhoto(page, path, "Alma");

  await host.clock.install();
  await host.goto(`${path}/slideshow`);
  const counter = host.locator("#join #frame-counter");
  await expect(counter).toHaveText("001");
  await expect(counter).toHaveAttribute("aria-label", "1 photo");

  await addPhoto(page, path, "Alma");
  await host.clock.fastForward(POLL_MS);
  await expect(counter).toHaveText("002", { timeout: 60_000 });
  await expect(counter).toHaveAttribute("aria-label", "2 photos");
});

test("slideshow drops a photo the host deleted within five polls, asking only for newer photos in between", async ({ browser, page }) => {
  test.setTimeout(60_000);
  const host = await signedInHost(browser, `show-del-${RUN}@example.com`);
  const path = await createEvent(host, `Show Del ${RUN}`);
  await addPhoto(page, path, "Alma");
  await addPhoto(page, path, "Alma");

  const listed = await page.request.get(`${path}/slideshow/photos`);
  const ids = ((await listed.json()) as { ids: string[] }).ids;
  expect(ids).toHaveLength(2);
  const [gone, kept] = ids as [string, string];

  const requested: string[] = [];
  host.on("request", (req) => requested.push(req.url()));
  await host.clock.install();
  await host.goto(`${path}/slideshow`);
  await expect(host.locator("#stage img.on")).toHaveAttribute("src", /\/display$/);

  runSql(`DELETE FROM photos WHERE id = '${gone}'`);
  const keptUrl = `${path}/photos/${kept}/display`;
  const goneUrl = `${path}/photos/${gone}/display`;
  const shown = host.locator("#stage img.on");
  const feedUrl = (url: string) => new URL(url).pathname === `${path}/slideshow/photos`;
  const firstPoll = requested.filter(feedUrl);
  expect(firstPoll.length).toBeGreaterThan(0);
  expect(new URL(firstPoll[0]!).search).toBe("");

  // Polls 2 to 5 are deltas; the sixth is the full list that notices the deletion.
  const feedQueries: string[] = [];
  host.on("request", (req) => {
    if (feedUrl(req.url())) feedQueries.push(new URL(req.url()).search);
  });
  for (let poll = 2; poll <= 6; poll++) {
    const answer = host.waitForResponse((res) => feedUrl(res.url()));
    await host.clock.fastForward(POLL_MS);
    await (await answer).finished();
  }
  expect(feedQueries.length).toBeGreaterThanOrEqual(5);
  expect(feedQueries.slice(0, 4).every((q) => q === `?after=${encodeURIComponent(kept)}`)).toBe(true);
  expect(feedQueries[4]).toBe("");
  await expect(shown).toHaveAttribute("src", keptUrl, { timeout: 15_000 });

  requested.length = 0;
  for (let i = 0; i < 3; i++) {
    await host.clock.runFor(SLIDE_MS);
    expect(await shown.getAttribute("src")).not.toBe(goneUrl);
    expect(await host.locator(`#stage img.on[data-id="${gone}"]`).count()).toBe(0);
  }
  expect(requested.filter((url) => url.endsWith(goneUrl))).toEqual([]);
});

test("tapping the slideshow shows the controls, then hides them", async ({ browser }) => {
  const host = await signedInHost(browser, `show-tap-${RUN}@example.com`);
  const path = await createEvent(host, `Show Tap ${RUN}`);
  await addPhoto(await browser.newPage(), path, "Alma");
  const context = await browser.newContext({ hasTouch: true });
  const token = (await host.context().cookies()).find((c) => c.name === "session")!.value;
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const tablet = await context.newPage();
  await tablet.goto(`${path}/slideshow`);
  await expect(tablet.locator("#stage img.on")).toHaveCount(1);

  const controls = tablet.locator("#controls");
  await expect(controls).toHaveJSProperty("hidden", true);
  await tablet.touchscreen.tap(20, 20);
  await expect(controls).toHaveJSProperty("hidden", false);
  await expect(controls).toHaveJSProperty("hidden", true, { timeout: 8_000 });
});

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("slideshow photos zoom slowly, and not with reduced motion", async ({ browser, page }) => {
    test.setTimeout(60_000);
    const host = await signedInHost(browser, `show-zoom-${RUN}@example.com`);
    const path = await createEvent(host, `Show Zoom ${RUN}`);
    await addPhoto(page, path, "Alma");

    await host.goto(`${path}/slideshow`);
    await expect(host.locator("#stage img.on")).toHaveCount(1);
    const slide = host.locator("#stage .slide.zoom");
    await expect(slide).toHaveCSS("animation-name", "slide-zoom");

    await host.emulateMedia({ reducedMotion: "reduce" });
    await expect(slide).toHaveCSS("animation-name", "none");
  });
});

test("slideshow credits the uploader's first name and the host can turn it off", async ({ browser, page }) => {
  test.setTimeout(60_000);
  const host = await signedInHost(browser, `show-name-${RUN}@example.com`);
  const path = await createEvent(host, `Show Name ${RUN}`);
  await addPhoto(page, path, "John Shaw");

  await host.goto(`${path}/slideshow`);
  const credit = host.locator("#credit");
  await expect(credit).toHaveText("by John");

  await host.mouse.move(100, 100);
  await host.mouse.move(300, 300);
  await host.getByRole("button", { name: "Names: on" }).click();
  await expect(credit).toBeHidden();
  await host.reload();
  await expect(host.locator("#stage img.on")).toHaveCount(1);
  await expect(credit).toBeHidden();
});

test("moving the mouse shows the slideshow controls, then hides them",async ({ browser }) => {
  const host = await signedInHost(browser, `show-move-${RUN}@example.com`);
  const path = await createEvent(host, `Show Move ${RUN}`);
  await host.goto(`${path}/slideshow`);

  const controls = host.locator("#controls");
  await expect(controls).toHaveJSProperty("hidden", true);
  await host.mouse.move(100, 100);
  await host.mouse.move(300, 300);
  await expect(controls).toHaveJSProperty("hidden", false);
  await expect(host.locator("body")).not.toHaveCSS("cursor", "none");
  await expect(controls).toHaveJSProperty("hidden", true, { timeout: 8_000 });
  await expect(host.locator("body")).toHaveCSS("cursor", "none");
});

test("Highlights only plays just the starred photo, and says when there are none", async ({ browser, page }) => {
  test.setTimeout(60_000);
  const host = await signedInHost(browser, `show-star-${RUN}@example.com`);
  const path = await createEvent(host, `Show Star ${RUN}`);
  await addPhoto(page, path, "Alma");
  await addPhoto(page, path, "Alma");

  await host.clock.install();
  await host.goto(`${path}/slideshow`);
  await expect(host.locator("#stage img.on")).toHaveCount(1);
  await host.mouse.move(100, 100);
  await host.mouse.move(300, 300);
  await host.getByRole("button", { name: "Highlights only: off" }).click();
  await expect(host.getByRole("button", { name: "Highlights only: on" })).toBeVisible();
  await expect(host.locator("#highlights-fallback")).toBeVisible();

  const listed = await page.request.get(`${path}/slideshow/photos`);
  const ids = ((await listed.json()) as { ids: string[] }).ids;
  const starred = ids[0]!;
  runSql(`UPDATE photos SET starred_at = ${Date.now()} WHERE id = '${starred}'`);

  await host.reload();
  const shown = host.locator("#stage img.on");
  await expect(shown).toHaveAttribute("src", `${path}/photos/${starred}/display`);
  await expect(host.locator("#highlights-fallback")).toBeHidden();
  for (let i = 0; i < 3; i++) {
    await host.clock.fastForward(2_000);
    await expect(shown).toHaveAttribute("src", `${path}/photos/${starred}/display`);
  }
});

test("the host can play just one album and new photos in it still arrive", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const host = await signedInHost(browser, `show-album-${RUN}@example.com`);
  const path = await createEvent(host, `Show Album ${RUN}`);
  await addPhoto(page, path, "Alma");
  await addPhoto(page, path, "Alma");
  const listed = await page.request.get(`${path}/slideshow/photos`);
  const [inAlbum, other] = ((await listed.json()) as { ids: string[] }).ids as [string, string];
  const joinAlbum = (id: string) => `UPDATE photos SET album_id = (SELECT id FROM albums WHERE name = 'First dance' AND event_id = photos.event_id) WHERE id = '${id}'`;
  runSql(`INSERT INTO albums (event_id, name, created_at) SELECT event_id, 'First dance', ${Date.now()} FROM photos WHERE id = '${inAlbum}'`);
  runSql(joinAlbum(inAlbum));

  await host.clock.install();
  await host.goto(`${path}/slideshow`);
  await expect(host.locator("#stage img.on")).toHaveCount(1);
  await host.mouse.move(100, 100);
  await host.mouse.move(300, 300);
  await host.locator("#album").selectOption({ label: "First dance" });

  const shown = host.locator("#stage img.on");
  const albumUrl = `${path}/photos/${inAlbum}/display`;
  await expect(shown).toHaveAttribute("src", albumUrl);
  for (let i = 0; i < 3; i++) {
    await host.clock.fastForward(2_000);
    await expect(shown).toHaveAttribute("src", albumUrl);
  }
  expect(await host.locator(`#stage img[data-id="${other}"].on`).count()).toBe(0);

  await addPhoto(page, path, "Alma");
  const latest = await page.request.get(`${path}/slideshow/photos`);
  const newest = ((await latest.json()) as { ids: string[] }).ids[2]!;
  runSql(joinAlbum(newest));
  await host.clock.fastForward(POLL_MS);
  await expect(async () => {
    await host.clock.fastForward(SLIDE_MS);
    await expect(host.locator(`#stage img.on[data-id="${newest}"]`)).toHaveCount(1, { timeout: 1_000 });
  }).toPass({ timeout: 60_000 });
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the host can pick 5 seconds per photo and the screen remembers it",async ({ browser, page }) => {
    test.setTimeout(60_000);
    const host = await signedInHost(browser, `show-speed-${RUN}@example.com`);
    const path = await createEvent(host, `Show Speed ${RUN}`);
    await addPhoto(page, path, "Alma");
    await addPhoto(page, path, "Alma");

    await host.clock.install();
    await host.goto(`${path}/slideshow`);
    const shown = host.locator("#stage img.on");
    await expect(shown).toHaveCount(1);
    const speed = host.locator("#speed");
    await expect(speed).toHaveValue("6");

    await host.mouse.move(100, 100);
    await host.mouse.move(300, 300);
    await speed.selectOption("5");
    await expect(host.locator("#stage .slide.zoom")).toHaveCSS("animation-duration", "5s");

    // Each photo stays five seconds: still there after 4, gone at 5.
    for (let i = 0; i < 2; i++) {
      const before = (await shown.getAttribute("src"))!;
      await host.clock.runFor(4_000);
      expect(await shown.getAttribute("src")).toBe(before);
      await host.clock.runFor(1_000);
      await expect(shown).not.toHaveAttribute("src", before);
    }

    await host.reload();
    await expect(speed).toHaveValue("5");
  });
});

test("the slideshow shows a full-screen join card every few photos, then carries on", async ({ browser, page }) => {
  test.setTimeout(60_000);
  const host = await signedInHost(browser, `show-card-${RUN}@example.com`);
  const path = await createEvent(host, `Show Card ${RUN}`);
  await addPhoto(page, path, "Alma");
  await addPhoto(page, path, "Alma");

  await host.clock.install();
  await host.goto(`${path}/slideshow?card-every=2`);
  const card = host.locator("#card");
  await expect(async () => {
    await host.clock.fastForward(SLIDE_MS);
    await expect(card).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(card).toContainText(`Show Card ${RUN}`);
  await expect(card).toContainText("Scan to add your photos");
  await expect(card.locator(".qr svg")).toBeVisible();
  await host.clock.fastForward(CARD_MS);
  await expect(card).toBeHidden({ timeout: 15_000 });
});

test("the slideshow requests the next photo right after the current one appears", async ({ browser, page }) => {
  test.setTimeout(60_000);
  const host = await signedInHost(browser, `show-next-${RUN}@example.com`);
  const path = await createEvent(host, `Show Next ${RUN}`);
  await addPhoto(page, path, "Alma");
  await addPhoto(page, path, "Alma");

  const requestedAt = new Map<string, number>();
  host.on("request", (req) => {
    if (req.url().endsWith("/display")) requestedAt.set(new URL(req.url()).pathname, Date.now());
  });
  await host.goto(`${path}/slideshow`);
  await expect(host.locator("#stage img.on")).toHaveCount(1);
  const shownAt = Date.now();
  await expect.poll(() => requestedAt.size, { timeout: 1_000 }).toBe(2);
  expect(Math.max(...requestedAt.values()) - shownAt).toBeLessThan(1_000);
});

type AddedImage = { complete: boolean; naturalWidth: number };

test("slideshow only adds photos that are fully decoded", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const host = await signedInHost(browser, `show-dec-${RUN}@example.com`);
  const path = await createEvent(host, `Show Decode ${RUN}`);
  await addPhoto(page, path, "Dana");

  await host.addInitScript(() => {
    const added: AddedImage[] = [];
    (window as unknown as { added: AddedImage[] }).added = added;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLImageElement) {
            added.push({ complete: node.complete, naturalWidth: node.naturalWidth });
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await host.goto(`${path}/slideshow`);
  await expect(host.locator("#stage img.on")).toHaveCount(1);

  const added = await host.evaluate(() => (window as unknown as { added: AddedImage[] }).added);
  expect(added.length).toBeGreaterThan(0);
  expect(added.every((img) => img.complete && img.naturalWidth > 0)).toBe(true);
});

test("slideshow tries each failing photo once per retry period instead of looping", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const host = await signedInHost(browser, `show-fail-${RUN}@example.com`);
  const path = await createEvent(host, `Show Fail ${RUN}`);
  await addPhoto(page, path, "Alma");
  await addPhoto(page, path, "Alma");

  const attempts = new Map<string, number>();
  await host.route("**/display", (route) => {
    const url = new URL(route.request().url()).pathname;
    attempts.set(url, (attempts.get(url) ?? 0) + 1);
    return route.abort();
  });
  await host.clock.install();
  await host.goto(`${path}/slideshow`);
  await expect.poll(() => attempts.size, { timeout: 30_000 }).toBe(2);
  await host.clock.runFor(5_000);
  await expect.poll(() => Math.min(...attempts.values())).toBeGreaterThanOrEqual(2);

  // One try per 2s retry, so about three in 5s; a tight loop would make hundreds.
  for (const count of attempts.values()) expect(count).toBeLessThanOrEqual(4);
});

test("on a phone held upright the join card shows the whole of an everyday event name", async ({ browser }) => {
  for (const width of [320, 390]) {
    const { host, path } = await hostEvent(browser, { name: "Lena & Tom’s wedding", photos: 1, viewport: { width, height: 700 } });
    await host.goto(`${path}/slideshow`);
    const name = host.locator("#join .name");
    await expect(name).toBeVisible();
    const cutOff = await name.evaluate((el) => ({ sideways: el.scrollWidth - el.clientWidth, below: el.scrollHeight - el.clientHeight }));
    expect(cutOff.sideways).toBeLessThanOrEqual(1);
    expect(cutOff.below).toBeLessThanOrEqual(4);
    const card = (await host.locator("#join").boundingBox())!;
    expect(card.x + card.width).toBeLessThanOrEqual(width);
  }
});
