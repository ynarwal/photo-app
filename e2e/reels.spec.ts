import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { addClip, addClips, createPaidEvent, signedInHost } from "./clips";
import { joinAs } from "./join";
import { distinct } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function joinedEvent(browser: Browser, page: Page, name: string): Promise<string> {
  const host = await signedInHost(browser, `reels-${name}-${RUN}@example.com`);
  const path = await createPaidEvent(host, `Reels ${name} ${RUN}`);
  await page.goto(path);
  await joinAs(page, "Alma");
  return path;
}

const tile = (page: Page, id: string) => page.locator(`#grid button.open[data-id="${id}"]`);
const reels = (page: Page) => page.locator("#reels");
const video = (page: Page, id: string) => page.locator(`#reels-list video[src$="/photos/${id}/clip"]`);
const nextButton = (page: Page) => page.getByRole("button", { name: "Next video" });
const isPaused = (page: Page, id: string) => video(page, id).evaluate((el) => (el as HTMLVideoElement).paused);
const playedSeconds = (page: Page, id: string) => video(page, id).evaluate((el) => (el as HTMLVideoElement).currentTime);
const isMuted = (page: Page, id: string) => video(page, id).evaluate((el) => (el as HTMLVideoElement).muted);

async function expectPlaying(page: Page, id: string) {
  await expect(video(page, id)).toHaveCount(1);
  await expect.poll(() => isPaused(page, id)).toBe(false);
  const from = await playedSeconds(page, id);
  await expect.poll(() => playedSeconds(page, id)).not.toBe(from);
}

async function swipe(page: Page, screens: 1 | -1) {
  await page.locator("#reels-list").evaluate((list, by) => list.scrollBy({ top: by * list.clientHeight, behavior: "instant" }), screens);
}

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("tapping a video plays it, a swipe plays the next and pauses the first, and Back closes the view", async ({ browser, page }) => {
    const path = await joinedEvent(browser, page, "swipe");
    const older = await addClip(page, path);
    const newer = await addClip(page, path);
    await page.goto(path);
    await expect(tile(page, newer).locator(".clip-mark")).toHaveText("0:03");
    await expect(tile(page, newer).getByRole("img")).toHaveAttribute("alt", /^Video by Alma, .*3 seconds$/);

    await tile(page, newer).click();
    await expect(reels(page)).toBeVisible();
    await expect(page.locator("#viewer")).toBeHidden();
    await expect(page.locator("#reels-who")).toHaveText("Alma");
    await expectPlaying(page, newer);
    await expect(video(page, newer)).toHaveClass(/has-frame/);
    await expect(nextButton(page)).toBeEnabled();

    await swipe(page, 1);
    await expectPlaying(page, older);
    await expect.poll(() => isPaused(page, newer)).toBe(true);

    await page.goBack();
    await expect(reels(page)).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(tile(page, older)).toBeFocused();
    await expect(page.locator("#reels-list video[src]")).toHaveCount(0);
  });

  test("many videos share three players and a few slides", async ({ browser, page }) => {
    test.setTimeout(90_000);
    const path = await joinedEvent(browser, page, "many");
    const ids = (await addClips(page, path, 9)).reverse();
    await page.goto(path);
    await tile(page, ids[0]!).click();
    await expect(nextButton(page)).toBeEnabled();
    for (const [place, id] of ids.entries()) {
      if (place > 0) await swipe(page, 1);
      await expectPlaying(page, id);
      await expect(page.locator("video:not(#review-clip)")).toHaveCount(3);
      expect(await page.locator(".reel-slide").count()).toBeLessThanOrEqual(7);
    }
    await expect(nextButton(page)).toBeDisabled();
  });

  test("a video in the middle opens at its own place, with newer ones above it", async ({ browser, page }) => {
    const path = await joinedEvent(browser, page, "middle");
    const [oldest, middle, newest] = await addClips(page, path, 3);
    await page.goto(path);
    await tile(page, middle!).click();
    await expectPlaying(page, middle!);
    await expect(page.getByRole("button", { name: "Previous video" })).toBeEnabled();
    await expect(nextButton(page)).toBeEnabled();
    await swipe(page, -1);
    await expectPlaying(page, newest!);
    await page.keyboard.press("ArrowDown");
    await expectPlaying(page, middle!);
    await page.keyboard.press("ArrowDown");
    await expectPlaying(page, oldest!);
  });

  test("sound turned on with a tap stays on for the next video, and a second tap pauses", async ({ browser, page }) => {
    const path = await joinedEvent(browser, page, "sound");
    const [older, newer] = await addClips(page, path, 2);
    await page.goto(path);
    await tile(page, newer!).click();
    await expectPlaying(page, newer!);
    expect(await isMuted(page, newer!)).toBe(true);

    await page.locator("#reels-list").click();
    await expect.poll(() => isMuted(page, newer!)).toBe(false);
    await expect(page.getByRole("button", { name: "Sound", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(nextButton(page)).toBeEnabled();
    await swipe(page, 1);
    await expectPlaying(page, older!);
    expect(await isMuted(page, older!)).toBe(false);

    await expect(async () => {
      await page.locator("#reels-list").click();
      expect(await isPaused(page, older!)).toBe(true);
    }).toPass();
    await expect(page.locator("#reels-stopped")).toBeVisible();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expectPlaying(page, older!);
    await page.keyboard.press("m");
    await expect.poll(() => isMuted(page, older!)).toBe(true);
  });
});

test("with reduced motion a video waits for the play button, and the next one plays by itself", async ({ browser, page }) => {
  const path = await joinedEvent(browser, page, "still");
  const next = await addClip(page, path);
  const id = await addClip(page, path);
  await page.goto(path);
  await tile(page, id).click();
  await expect(page.locator("#reels-stopped")).toBeVisible();
  expect(await isPaused(page, id)).toBe(true);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectPlaying(page, id);
  await expect(nextButton(page)).toBeEnabled();
  await swipe(page, 1);
  await expectPlaying(page, next);
});

test("likes and comments in the view stay in step with the grid", async ({ browser, page }) => {
  const path = await joinedEvent(browser, page, "likes");
  const id = await addClip(page, path);
  await page.goto(path);
  await tile(page, id).click();
  const figure = page.locator("#grid figure", { has: page.locator(`button.open[data-id="${id}"]`) });

  await reels(page).getByRole("button", { name: "Like, 0 likes" }).click();
  await expect(reels(page).getByRole("button", { name: "Like, 1 like" })).toHaveAttribute("aria-pressed", "true");
  await expect(figure.locator("button.like .n")).toHaveText("1");

  await reels(page).getByRole("button", { name: "Comments, 0" }).click();
  const sheet = page.locator("#reels-comments-sheet");
  await sheet.getByLabel("Add a comment").fill("What a goal");
  await sheet.getByRole("button", { name: "Post" }).click();
  await expect(sheet.locator(".comment")).toContainText("What a goal");
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(reels(page)).toBeVisible();
  await expect(reels(page).getByRole("button", { name: "Comments, 1" })).toBeVisible();
  await expect(figure).toHaveAttribute("data-comments", "1");
});

test("a guest deletes their own video and the next one takes its place", async ({ browser, page }) => {
  const path = await joinedEvent(browser, page, "delete");
  const [older, newer] = await addClips(page, path, 2);
  await page.goto(path);
  await tile(page, newer!).click();
  await expect(nextButton(page)).toBeEnabled();
  await page.getByRole("button", { name: "Delete video" }).click();
  const sheet = page.locator("#reels-delete-sheet");
  await expect(sheet).toContainText("Delete your video?");
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(tile(page, newer!)).toHaveCount(0);
  await expect(video(page, older!)).toHaveCount(1);
  await expect(nextButton(page)).toBeDisabled();

  await page.getByRole("button", { name: "Delete video" }).click();
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(reels(page)).toBeHidden();
  await expect(page.locator("#grid button.open")).toHaveCount(0);
});

test("the photo viewer steps over videos and doesn't count them", async ({ browser, page }) => {
  const path = await joinedEvent(browser, page, "photos");
  const addPhoto = async (count: number) => {
    await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
    await expect(page.locator("#grid button.open")).toHaveCount(count);
  };
  await addPhoto(1);
  await addClip(page, path);
  await page.goto(path);
  await addPhoto(3);
  await page.goto(path);

  await page.locator("#grid button.open:not([data-clip])").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#position")).toHaveText("1 of 2");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#position")).toHaveText("2 of 2");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#position")).toHaveText("2 of 2");
});
