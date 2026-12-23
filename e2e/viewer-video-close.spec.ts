import { expect, test, type Page } from "./test";
import { addClips } from "./clips";
import { DOWN, drag, expectPlaying, isPlaying, joinedEvent, LEFT, pullThenAddFinger, swipe, tile, video, viewer } from "./viewer-video";
import { distinct } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const stage = (page: Page) => page.locator("#stage");
const fade = (page: Page) => viewer(page).evaluate((el) => el.style.getPropertyValue("--fade"));

async function middleOfVideo(page: Page) {
  const box = (await page.locator("#video-controls").boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.3 };
}

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("pulling a video down moves it with the finger, stops it, and closes back to that video's tile", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "pull");
    const [older, newer] = await addClips(page, path, 2);
    await page.goto(path);
    await tile(page, newer!).click();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await swipe(page, LEFT);
    await expectPlaying(page, older!);

    const lift = await drag(page, await middleOfVideo(page), { x: 10, y: 260 }, { staysDown: true });
    await expect(page.locator("#flyer canvas")).toBeVisible();
    await expect(viewer(page)).toHaveClass(/flying/);
    expect(Number(await fade(page))).toBeLessThan(0.5);
    expect(await isPlaying(page, older!)).toBe(false);
    await expect(tile(page, older!).locator("img")).toHaveCSS("visibility", "hidden");
    // The picture under the finger is the video's own frame, not an empty canvas.
    const middle = await page.locator("#flyer canvas").evaluate((el) => [...(el as HTMLCanvasElement).getContext("2d")!.getImageData(5, 5, 1, 1).data]);
    expect(middle[3]).toBe(255);
    expect(middle[2]).toBeGreaterThan(100);
    await lift();

    await expect(viewer(page)).toBeHidden();
    await expect(tile(page, older!)).toBeFocused();
    await expect(tile(page, older!).locator("img")).toHaveCSS("visibility", "visible");
    await expect(page.locator("#slide-full video[src]")).toHaveCount(0);
  });

  test("a short, slow pull springs back and the video plays on", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "spring");
    const [id] = await addClips(page, path, 1);
    await page.goto(path);
    await tile(page, id!).click();
    await expectPlaying(page, id!);
    await expect(viewer(page)).not.toHaveClass(/flying/);
    const lift = await drag(page, await middleOfVideo(page), { x: 0, y: 60 }, { staysDown: true });
    await expect(viewer(page)).toHaveClass(/flying/);
    // Holding still before letting go makes it a slow pull rather than a flick.
    const heldFrom = await page.evaluate(() => performance.now());
    await page.waitForFunction((since) => performance.now() - since > 200, heldFrom);
    await lift();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await expect(viewer(page)).toBeVisible();
    expect(await fade(page)).toBe("");
    await expectPlaying(page, id!);
  });

  test("a quick pull down that starts on an arrow closes the video", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "arrow");
    const [, newer] = await addClips(page, path, 2);
    await page.goto(path);
    await tile(page, newer!).click();
    await expectPlaying(page, newer!);
    await expect(viewer(page)).not.toHaveClass(/flying/);
    const arrow = (await page.locator("#next").boundingBox())!;
    await drag(page, { x: arrow.x + arrow.width / 2, y: arrow.y + 10 }, { x: 0, y: 100 }, { steps: 3 });
    await expect(viewer(page)).toBeHidden();
    await expect(tile(page, newer!)).toBeFocused();
  });

  test("a sideways swipe that drifts down still goes to the next video", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "drift");
    const [older, newer] = await addClips(page, path, 2);
    await page.goto(path);
    await tile(page, newer!).click();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await swipe(page, { x: -0.7, y: 0.1 });
    await expectPlaying(page, older!);
    await expect(viewer(page)).toBeVisible();
  });

  test("a video that is still loading can be pulled down too", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "loading");
    const [id] = await addClips(page, path, 1);
    await page.goto(path);
    await page.route("**/clip", () => {});
    await tile(page, id!).click();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await expect(page.getByRole("img", { name: "Loading" })).toBeVisible();
    const lift = await drag(page, await middleOfVideo(page), { x: 0, y: 260 }, { staysDown: true });
    await expect(page.locator("#flyer img")).toBeVisible();
    await lift();
    await expect(viewer(page)).toBeHidden();
    await expect(tile(page, id!)).toBeFocused();
  });

  test("a second finger during a pull lets the video, or a photo, spring back instead of getting stuck", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "two-fingers");
    const [id] = await addClips(page, path, 1);
    await page.goto(path);
    await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
    await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(2);
    for (const opened of [tile(page, id!), page.locator("#grid button.open:not([data-clip])")]) {
      await opened.click();
      await expect(viewer(page)).not.toHaveClass(/flying/);
      const lift = await pullThenAddFinger(page, { x: 200, y: 250 }, 200);
      await expect(viewer(page)).not.toHaveClass(/flying/);
      await lift();
      await expect(viewer(page)).toBeVisible();
      expect(await fade(page)).toBe("");
      if (await page.locator("#video-controls").isVisible()) await expectPlaying(page, id!);
      await page.locator("#close").click();
      await expect(viewer(page)).toBeHidden();
    }
  });

  test("closing while a short pull springs back never starts the video again", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "no-sound");
    const [id] = await addClips(page, path, 1);
    await page.goto(path);
    await tile(page, id!).click();
    await expectPlaying(page, id!);
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await page.evaluate(() => {
      const closeDuringTheSpring = () => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          document.body.dataset.played = "after closing";
          return play.call(this);
        };
        document.querySelector<HTMLElement>("#close")!.click();
      };
      document.querySelector("#stage")!.addEventListener("pointerup", () => setTimeout(closeDuringTheSpring), { once: true });
    });
    const lift = await drag(page, await middleOfVideo(page), { x: 0, y: 60 }, { staysDown: true });
    const heldFrom = await page.evaluate(() => performance.now());
    await page.waitForFunction((since) => performance.now() - since > 200, heldFrom);
    await lift();
    await expect(viewer(page)).toBeHidden();
    // Longer than the spring back takes, since that is when the video would have started again.
    const closedAt = await page.evaluate(() => performance.now());
    await page.waitForFunction((since) => performance.now() - since > 1_000, closedAt);
    await expect(page.locator("body")).not.toHaveAttribute("data-played");
  });

  test("a video whose tile is gone from the grid still closes", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "no-tile");
    const [older, newer] = await addClips(page, path, 2);
    await page.goto(path);
    await tile(page, newer!).click();
    await expectPlaying(page, newer!);
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await tile(page, newer!).evaluate((el) => el.closest("figure")!.remove());
    await swipe(page, DOWN);
    await expect(viewer(page)).toBeHidden();
    await expect(tile(page, older!)).toBeVisible();
  });

  test("a pull inside an open sheet closes the sheet and leaves the video", async ({ browser, page }) => {
    const { path, host } = await joinedEvent(browser, page, "sheet");
    const [id] = await addClips(page, path, 1);
    await host.goto(path);
    await tile(host, id!).click();
    await expect(viewer(host)).not.toHaveClass(/flying/);
    await host.locator("#more-btn").click();
    const sheet = host.locator("#more-sheet");
    await expect(sheet).toBeVisible();
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
    const title = (await sheet.locator("#more-title").boundingBox())!;
    await drag(host, { x: title.x + 60, y: title.y + title.height / 2 }, { x: 0, y: 200 });
    await expect(sheet).toBeHidden();
    await expect(viewer(host)).toBeVisible();
    await expect(video(host, id!)).toHaveCount(1);
  });
});

test("with reduced motion a pull still closes the video, without moving it", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "calm");
  const [id] = await addClips(page, path, 1);
  await page.goto(path);
  await tile(page, id!).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectPlaying(page, id!);
  const lift = await drag(page, await middleOfVideo(page), { x: 0, y: 260 }, { staysDown: true });
  await expect(viewer(page)).not.toHaveClass(/flying/);
  await expect(stage(page)).toBeVisible();
  await lift();
  await expect(viewer(page)).toBeHidden();
  await expect(tile(page, id!)).toBeFocused();
});
