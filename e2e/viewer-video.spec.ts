import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { addClip, addClips } from "./clips";
import { drag, expectPlaying, isMuted, isPlaying, joinedEvent, LEFT, RIGHT, swipe, tile, UP, video, viewer } from "./viewer-video";
import { chooseFromMore } from "./viewer-more";
import { catchShares, lastShared, shareCount } from "./share-sheet";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const PAST_BAR_HIDE_MS = 4_000;
const FULL_PAGE = 120;

const position = (page: Page) => page.locator("#position");
const eventIdOf = (path: string) => `(SELECT id FROM events WHERE share_token = '${path.split("/")[2]}')`;

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("tapping a video plays it, a swipe plays the next and stops the first, and Back returns to its tile", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "swipe");
    const older = await addClip(page, path);
    const newer = await addClip(page, path);
    await page.goto(path);
    await expect(tile(page, newer).locator(".clip-mark")).toHaveText("0:03");
    await expect(tile(page, newer).getByRole("img")).toHaveAttribute("alt", /^Video by Alma, .*3 seconds$/);

    await tile(page, newer).click();
    await expect(page.getByRole("dialog", { name: "Video" })).toBeVisible();
    await expect(page.locator("#who")).toHaveText("Alma");
    await expect(position(page)).toHaveText("1 of 2");
    await expectPlaying(page, newer);
    await expect(video(page, newer)).toBeVisible();
    await expect(viewer(page)).not.toHaveClass(/flying/);

    await swipe(page, LEFT);
    await expect(position(page)).toHaveText("2 of 2");
    await expectPlaying(page, older);
    expect(await isPlaying(page, newer)).toBe(false);

    await page.goBack();
    await expect(viewer(page)).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(tile(page, older)).toBeFocused();
    await expect(page.locator("#slide-full video[src]")).toHaveCount(0);
  });

  test("many videos share three players, one playing at a time", async ({ browser, page }) => {
    test.setTimeout(90_000);
    const { path } = await joinedEvent(browser, page, "many");
    const ids = (await addClips(page, path, 6)).reverse();
    await page.goto(path);
    await tile(page, ids[0]!).click();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    for (const [place, id] of ids.entries()) {
      if (place > 0) await swipe(page, LEFT);
      await expectPlaying(page, id);
      await expect(page.locator("#viewer video")).toHaveCount(3);
      const playing = await page.locator("#viewer video").evaluateAll((all) => all.filter((el) => el instanceof HTMLVideoElement && !el.paused).length);
      expect(playing).toBe(1);
    }
    await expect(page.locator("#next")).toBeHidden();
  });

  test("a video opens at its own place, with newer ones to the left and older ones to the right", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "middle");
    const [oldest, middle, newest] = await addClips(page, path, 3);
    await page.goto(path);
    await tile(page, middle!).click();
    await expectPlaying(page, middle!);
    await expect(page.getByRole("button", { name: "Previous video" })).toBeAttached();
    await expect(page.getByRole("button", { name: "Next video" })).toBeAttached();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await swipe(page, RIGHT);
    await expectPlaying(page, newest!);
    await page.keyboard.press("ArrowRight");
    await expectPlaying(page, middle!);
    await page.keyboard.press("ArrowRight");
    await expectPlaying(page, oldest!);
  });

  for (const [held, size] of Object.entries({ upright: { width: 390, height: 710 }, "on its side": { width: 740, height: 360 } })) {
    test(`on a phone held ${held} a swipe that starts on an arrow moves on`, async ({ browser, page }) => {
      const { path } = await joinedEvent(browser, page, `arrow-${size.width}`);
      const [oldest, middle] = await addClips(page, path, 3);
      await page.setViewportSize(size);
      await page.goto(path);
      await tile(page, middle!).click();
      await expectPlaying(page, middle!);
      await expect(viewer(page)).not.toHaveClass(/flying/);
      const centreOf = async (arrow: string) => {
        const box = (await page.locator(arrow).boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      await drag(page, await centreOf("#next"), { x: -size.width * 0.6, y: -5 });
      await expect(position(page)).toHaveText("3 of 3");
      await expectPlaying(page, oldest!);
      await drag(page, await centreOf("#prev"), { x: size.width * 0.6, y: -5 });
      await expect(position(page)).toHaveText("2 of 3");
      await expectPlaying(page, middle!);
    });
  }

  test("swiping up and the up and down keys do nothing", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "up");
    const [, middle] = await addClips(page, path, 3);
    await page.goto(path);
    await tile(page, middle!).click();
    await expectPlaying(page, middle!);
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await swipe(page, UP);
    for (const key of ["ArrowDown", "ArrowUp", "PageDown", "PageUp"]) await page.keyboard.press(key);
    await expect(position(page)).toHaveText("2 of 3");
    await expectPlaying(page, middle!);
  });

  test("sound turned on with a tap stays on for the next video, and a second tap pauses", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "sound");
    const [older, newer] = await addClips(page, path, 2);
    await page.goto(path);
    await tile(page, newer!).click();
    await expectPlaying(page, newer!);
    expect(await isMuted(page, newer!)).toBe(true);
    await expect(viewer(page)).not.toHaveClass(/flying/);

    await page.locator("#stage").click();
    await expect.poll(() => isMuted(page, newer!)).toBe(false);
    await expect(page.getByRole("button", { name: "Sound", exact: true })).toHaveAttribute("aria-pressed", "true");
    await swipe(page, LEFT);
    await expectPlaying(page, older!);
    expect(await isMuted(page, older!)).toBe(false);

    await page.locator("#stage").click();
    await expect.poll(() => isPlaying(page, older!)).toBe(false);
    await expect(page.locator("#video-stopped")).toBeVisible();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expectPlaying(page, older!);
    await page.keyboard.press("m");
    await expect.poll(() => isMuted(page, older!)).toBe(true);
  });

  test("a video stops while the page is hidden and plays on afterwards", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "hidden");
    const id = await addClip(page, path);
    await page.goto(path);
    await tile(page, id).click();
    await expectPlaying(page, id);
    const setHidden = (isHidden: boolean) =>
      page.evaluate((hidden) => {
        Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, isHidden);
    await setHidden(true);
    await expect.poll(() => isPlaying(page, id)).toBe(false);
    await setHidden(false);
    await expectPlaying(page, id);
  });

  test("a finger swipes from a photo to a video, on to the next photo and back, and one Back returns to the grid", async ({ browser, page }) => {
    const { path, clip } = await photoVideoPhoto(browser, page, "sideways");

    await page.locator("#grid button.open").first().click();
    await expect(position(page)).toHaveText("1 of 3");
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await expect(page.locator("#video-controls")).toBeHidden();
    await swipe(page, LEFT);
    await expect(position(page)).toHaveText("2 of 3");
    await expectPlaying(page, clip);
    await swipe(page, LEFT);
    await expect(position(page)).toHaveText("3 of 3");
    expect(await isPlaying(page, clip)).toBe(false);
    await expect(page.locator("#video-controls")).toBeHidden();
    await swipe(page, RIGHT);
    await expectPlaying(page, clip);
    await swipe(page, RIGHT);
    await expect(position(page)).toHaveText("1 of 3");

    await page.goBack();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  });
});

test("with reduced motion a video waits for the play button, and the next one plays by itself", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "still");
  const next = await addClip(page, path);
  const id = await addClip(page, path);
  await page.goto(path);
  await tile(page, id).click();
  await expect(page.locator("#video-stopped")).toBeVisible();
  expect(await isPlaying(page, id)).toBe(false);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectPlaying(page, id);
  await swipe(page, LEFT);
  await expectPlaying(page, next);
});

test("the icons sit in the middle of the viewer's round buttons", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "icons");
  const id = await addClip(page, path);
  await page.goto(path);
  await tile(page, id).click();
  for (const button of ["close", "video-play", "video-sound"]) {
    const circle = (await page.locator(`#${button}`).boundingBox())!;
    const icon = (await page.locator(`#${button} svg`).filter({ visible: true }).boundingBox())!;
    expect(icon.x + icon.width / 2, button).toBeCloseTo(circle.x + circle.width / 2, 0);
    expect(icon.y + icon.height / 2, button).toBeCloseTo(circle.y + circle.height / 2, 0);
  }
});

test("likes and comments on a video stay in step with the grid", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "likes");
  const id = await addClip(page, path);
  await page.goto(path);
  await tile(page, id).click();
  const figure = page.locator("#grid figure", { has: page.locator(`button.open[data-id="${id}"]`) });

  const like = viewer(page).getByRole("button", { name: "Like", exact: true });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(figure.locator("button.like .n")).toHaveText("1");
  await page.getByRole("button", { name: "Liked by 1" }).click();
  await expect(page.locator("#likers li")).toHaveText("Alma");
  await page.locator("#likers-close").click();

  await viewer(page).getByRole("button", { name: "Comments, 0" }).click();
  await page.getByLabel("Add a comment").fill("What a goal");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments .comment")).toContainText("What a goal");
  await page.getByRole("button", { name: "Close comments" }).click();
  await expect(viewer(page)).toBeVisible();
  await expect(viewer(page).getByRole("button", { name: "Comments, 1" })).toBeVisible();
  await expect(figure).toHaveAttribute("data-comments", "1");
});

test("typing a comment on a video never pauses it or changes its sound", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "typing");
  const id = await addClip(page, path);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(path);
  await tile(page, id).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectPlaying(page, id);
  await page.locator("#comment-input").pressSequentially("mmm so good");
  await expect(page.locator("#comment-input")).toHaveValue("mmm so good");
  await expectPlaying(page, id);
  expect(await isMuted(page, id)).toBe(true);
  await page.locator("#video-sound").click();
  await page.keyboard.press("m");
  await expect.poll(() => isMuted(page, id)).toBe(true);
});

test("a guest deletes their own video, and lands on the next tile", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "delete");
  const [older, newer] = await addClips(page, path, 2);
  await page.goto(path);
  await tile(page, newer!).click();
  await page.getByRole("button", { name: "Delete video" }).click();
  const sheet = page.locator("#delete-sheet");
  await expect(sheet).toContainText("Delete your video?");
  await page.route("**/delete", (route) => route.abort());
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("#toast")).toHaveText("Couldn’t delete the video.");
  await page.unroute("**/delete");
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(viewer(page)).toBeHidden();
  await expect(tile(page, newer!)).toHaveCount(0);
  await expect(tile(page, older!)).toBeFocused();
});

// Newest first in the grid: a photo, a video, a photo.
async function photoVideoPhoto(browser: Browser, page: Page, name: string): Promise<{ path: string; clip: string }> {
  const { path } = await joinedEvent(browser, page, name);
  const addPhoto = async (count: number) => {
    await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
    await expect(page.locator("#grid button.open")).toHaveCount(count);
  };
  await addPhoto(1);
  const clip = await addClip(page, path);
  await page.goto(path);
  await addPhoto(3);
  await page.goto(path);
  return { path, clip };
}

test("the arrow keys go from a photo to a video and on to the next photo, and count them all", async ({ browser, page }) => {
  const { clip } = await photoVideoPhoto(browser, page, "photos");
  const said = page.locator("#photo-announce");

  await page.locator("#grid button.open:not([data-clip])").first().click();
  await expect(page.getByRole("dialog", { name: "Photo" })).toBeVisible();
  await expect(position(page)).toHaveText("1 of 3");
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText("2 of 3");
  await expect(video(page, clip)).toHaveCount(1);
  await expect(said).toHaveText("Video by Alma, 3 seconds, 2 of 3");
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText("3 of 3");
  await expect(page.getByRole("dialog", { name: "Photo" })).toBeVisible();
  await expect(said).toHaveText("Photo by Alma, 3 of 3");
  await page.keyboard.press("ArrowRight");
  await expect(position(page)).toHaveText("3 of 3");
  await page.keyboard.press("ArrowLeft");
  await expect(video(page, clip)).toHaveCount(1);
});

// Rows without files are enough, since only their place in the grid matters.
function addPhotosNewerThan(path: string, clip: string, count: number) {
  runSql(`UPDATE photos SET created_at = 1000 WHERE id = '${clip}'`);
  const start = randomUUID().slice(0, 30);
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${start}' || printf('%06x', i), ${eventIdOf(path)}, 'Cleo', 'image/jpeg', 2000 + i FROM n`,
  );
}

test("a swipe past the photos loaded so far brings the next page and plays the video there, and its link opens it", async ({ browser, page }) => {
  const { path, host } = await joinedEvent(browser, page, "paging");
  const clip = await addClip(page, path);
  addPhotosNewerThan(path, clip, FULL_PAGE);
  await page.goto(path);
  await page.locator("#grid button.open").nth(FULL_PAGE - 1).click();
  await expect(position(page)).toHaveText(`${FULL_PAGE} of ${FULL_PAGE + 1}`);
  await expect(page.locator("#next")).toBeAttached();
  await expect(tile(page, clip)).toHaveCount(1);
  await expect(page.locator("#slide-next")).toBeVisible();
  await swipe(page, LEFT);
  await expect(position(page)).toHaveText(`${FULL_PAGE + 1} of ${FULL_PAGE + 1}`);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectPlaying(page, clip);

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy link to video" }).click();
  await expect(page.locator("#toast")).toHaveText("Link copied");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain(`${path}#photo-${clip}`);
  await host.goto(link);
  await expect(host.getByRole("dialog", { name: "Video" })).toBeVisible();
  await expect(video(host, clip)).toHaveCount(1);
  await host.goBack();
  await expect(viewer(host)).toBeHidden();
});

test("a host highlights a video, puts it in an album and finds no cover action, and a guest finds none of these", async ({ browser, page }) => {
  const { path, host } = await joinedEvent(browser, page, "host");
  const clip = await addClip(page, path);
  runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${eventIdOf(path)}, 'Ceremony', 1000)`);
  await host.goto(path);
  await tile(host, clip).click();
  const figure = host.locator("#grid figure", { has: host.locator(`button.open[data-id="${clip}"]`) });
  await host.getByRole("button", { name: "Highlight" }).and(host.locator("#star-full")).click();
  await expect(host.locator("#star-full")).toHaveAttribute("aria-pressed", "true");
  await expect(figure).toHaveAttribute("data-starred", "1");

  await host.locator("#more-btn").click();
  const choices = host.locator("#more-sheet [data-action]");
  await expect(choices.filter({ visible: true })).toHaveText(["Add to album", "Copy link", "Delete"]);
  await expect(host.locator("#more-sheet").getByRole("button", { name: "Delete video" })).toBeVisible();
  await host.locator("#more-close").click();
  await chooseFromMore(host, "Add to album");
  await host.locator(".album-choice", { hasText: "Ceremony" }).click();
  await expect(host.locator("#toast")).toHaveText("Added to album");

  await host.setViewportSize({ width: 1280, height: 800 });
  await expect(host.locator("#delete")).toBeVisible();
  await expect(host.locator("#use-as-cover")).toBeHidden();

  await page.goto(path);
  await tile(page, clip).click();
  for (const id of ["star-full", "add-to-album", "use-as-cover", "more-btn"]) await expect(page.locator(`#${id}`)).toHaveCount(0);
});

test("on a computer a video has the photo's bar, comments beside it, and controls that stay", async ({ browser }) => {
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });
  const page = await desktop.newPage();
  const { clip } = await photoVideoPhoto(browser, page, "computer");
  await page.clock.install();
  const boxes = async () => Promise.all(["close", "viewer-bar", "who", "comments-panel", "prev", "next", "like-full", "download"].map((id) => page.locator(`#${id}`).boundingBox()));

  await page.locator("#grid button.open").first().click();
  await page.keyboard.press("ArrowRight");
  await expect(video(page, clip)).toHaveCount(1);
  const [, bar] = await boxes();
  const picture = (await page.locator("#video-controls").boundingBox())!;
  expect(picture.y + picture.height).toBeLessThanOrEqual(bar!.y + 1);
  await expect(page.locator("#download").getByText("Download")).toBeVisible();
  await expect(page.locator("#comments-panel")).toBeVisible();
  await page.mouse.move(400, 300);
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
  await expect(page.locator("#next")).toBeVisible();

  const onVideo = await boxes();
  await page.locator("#next").click();
  await expect(position(page)).toHaveText("3 of 3");
  await page.locator("#prev").click();
  await page.locator("#prev").click();
  await expect(position(page)).toHaveText("1 of 3");
  const onPhoto = await boxes();
  // The first photo has nothing before it, so it alone has no button there.
  for (const index of [0, 1, 2, 3, 5, 6, 7]) expect(onVideo[index], String(index)).toEqual(onPhoto[index]);
});

test("a phone shares a small video, downloads a big one, and never fetches a file nobody asked for", async ({ browser, page }) => {
  await catchShares(page);
  const { path } = await joinedEvent(browser, page, "save");
  const id = await addClip(page, path);
  const originals: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(`/photos/${id}/original`)) originals.push(request.url());
  });
  await page.goto(path);
  await tile(page, id).click();
  const middle = page.viewportSize()!;
  for (let i = 0; i < 2; i++) await page.touchscreen.tap(middle.width / 2, middle.height * 0.4);
  await expect(page.locator("#stage")).toHaveAttribute("data-zoom", "1");
  expect(originals).toEqual([]);
  await viewer(page).getByRole("link", { name: "Download", exact: true }).click();
  await expect.poll(() => shareCount(page)).toBe(1);
  const [file] = await lastShared(page);
  expect(file!.equals(await (await page.request.get(`${path}/photos/${id}/original`)).body())).toBe(true);

  runSql(`UPDATE photos SET original_bytes = 90000000 WHERE id = '${id}'`);
  await page.goto(path);
  await tile(page, id).click();
  const [download] = await Promise.all([page.waitForEvent("download"), viewer(page).getByRole("link", { name: "Download", exact: true }).click()]);
  expect(download.url()).toContain(`/photos/${id}/original?download=1`);
  expect(await shareCount(page)).toBe(0);
});

test("a computer never fetches a video's original just to show it", async ({ browser }) => {
  const desktop = await browser.newContext({ viewport: { width: 1920, height: 1200 }, hasTouch: false, isMobile: false });
  const page = await desktop.newPage();
  const { path } = await joinedEvent(browser, page, "original");
  const id = await addClip(page, path);
  const originals: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/original")) originals.push(request.url());
  });
  await page.goto(path);
  await tile(page, id).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectPlaying(page, id);
  await expect(page.locator("#slide-full")).not.toHaveClass(/loading/);
  expect(originals).toEqual([]);
});

test.describe("a video that won't play", () => {
  test("says so and offers the download when this device can't play it", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "broken");
    const id = await addClip(page, path);
    await page.route("**/clip", (route) => route.fulfill({ status: 200, contentType: "video/mp4", body: "not a video" }));
    await page.goto(path);
    await tile(page, id).click();
    const message = page.getByRole("alert").filter({ hasText: "This device can’t play this video." });
    await expect(message).toBeVisible();
    await expect(message.getByRole("link", { name: "Download video" })).toHaveAttribute("href", new RegExp(`/photos/${id}/original\\?download=1$`));
    await expect(page.locator("#video-play")).toBeHidden();
  });

  test("waits for a tap when there was no signal, and then plays", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "offline");
    const id = await addClip(page, path);
    await page.route("**/clip", (route) => route.abort());
    await page.goto(path);
    await tile(page, id).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.locator("#video-stopped")).toBeVisible();
    await page.unroute("**/clip");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expectPlaying(page, id);
  });

  test("leaves the page when someone deleted it, and the next photo or video takes its place", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "gone");
    const [older, newer] = await addClips(page, path, 2);
    await page.route(`**/photos/${newer}/clip`, (route) => route.fulfill({ status: 404 }));
    await page.goto(path);
    await tile(page, newer!).click();
    await expect(video(page, older!)).toHaveCount(1);
    await expect(tile(page, newer!)).toHaveCount(0);
    await expect(position(page)).toHaveText("1 of 1");
    await expect(page.locator("#toast")).toHaveText("This video has been deleted.");
  });
});
