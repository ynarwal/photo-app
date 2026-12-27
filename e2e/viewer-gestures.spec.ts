import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { addPhotos, DOWN, drag, joinedEvent, LEFT, pullThenAddFinger, RIGHT, swipe, tile, UP, viewer } from "./viewer-gestures";
import { runSql } from "./worker";

const FULL_PAGE = 120;

const position = (page: Page) => page.locator("#position");
const fade = (page: Page) => viewer(page).evaluate((el) => el.style.getPropertyValue("--fade"));

async function expectShown(page: Page, id: string): Promise<void> {
  await expect(page.locator("#full")).toHaveAttribute("src", new RegExp(id));
}

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a photo opens at its own place, with newer ones to the left and older ones to the right", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "middle");
    const [oldest, middle, newest] = await addPhotos(page, path, 3);
    await tile(page, middle!).click();
    await expect(position(page)).toHaveText("2 of 3");
    await expect(page.getByRole("button", { name: "Previous photo" })).toBeAttached();
    await expect(page.getByRole("button", { name: "Next photo" })).toBeAttached();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await swipe(page, RIGHT);
    await expect(position(page)).toHaveText("1 of 3");
    await expectShown(page, newest!);
    await page.keyboard.press("ArrowRight");
    await expectShown(page, middle!);
    await page.keyboard.press("ArrowRight");
    await expect(position(page)).toHaveText("3 of 3");
    await expectShown(page, oldest!);
  });

  for (const [held, size] of Object.entries({ upright: { width: 390, height: 710 }, "on its side": { width: 740, height: 360 } })) {
    test(`on a phone held ${held} a swipe that starts on an arrow moves on`, async ({ browser, page }) => {
      const { path } = await joinedEvent(browser, page, `arrow-${size.width}`);
      const [, middle] = await addPhotos(page, path, 3);
      await page.setViewportSize(size);
      await page.goto(path);
      await tile(page, middle!).click();
      await expect(position(page)).toHaveText("2 of 3");
      await expect(viewer(page)).not.toHaveClass(/flying/);
      const centreOf = async (arrow: string) => {
        const box = (await page.locator(arrow).boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      await drag(page, await centreOf("#next"), { x: -size.width * 0.6, y: -5 });
      await expect(position(page)).toHaveText("3 of 3");
      await drag(page, await centreOf("#prev"), { x: size.width * 0.6, y: -5 });
      await expect(position(page)).toHaveText("2 of 3");
    });
  }

  test("swiping up and the up and down keys do nothing", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "up");
    const [, middle] = await addPhotos(page, path, 3);
    await tile(page, middle!).click();
    await expect(position(page)).toHaveText("2 of 3");
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await swipe(page, UP);
    for (const key of ["ArrowDown", "ArrowUp", "PageDown", "PageUp"]) await page.keyboard.press(key);
    await expect(position(page)).toHaveText("2 of 3");
    await expect(viewer(page)).toBeVisible();
  });

  test("a sideways swipe that drifts down still goes to the next photo", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "drift");
    const [older, newer] = await addPhotos(page, path, 2);
    await tile(page, newer!).click();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await swipe(page, { x: -0.7, y: 0.1 });
    await expect(position(page)).toHaveText("2 of 2");
    await expectShown(page, older!);
    await expect(viewer(page)).toBeVisible();
  });

  test("a quick pull down that starts on an arrow closes the photo", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "arrow");
    const [, newer] = await addPhotos(page, path, 2);
    await tile(page, newer!).click();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    const arrow = (await page.locator("#next").boundingBox())!;
    await drag(page, { x: arrow.x + arrow.width / 2, y: arrow.y + 10 }, { x: 0, y: 100 }, { steps: 3 });
    await expect(viewer(page)).toBeHidden();
    await expect(tile(page, newer!)).toBeFocused();
  });

  test("a second finger during a pull lets the photo spring back instead of getting stuck", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "two-fingers");
    const [id] = await addPhotos(page, path, 1);
    await tile(page, id!).click();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    const lift = await pullThenAddFinger(page, { x: 200, y: 250 }, 200);
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await lift();
    await expect(viewer(page)).toBeVisible();
    expect(await fade(page)).toBe("");
    await page.locator("#close").click();
    await expect(viewer(page)).toBeHidden();
  });

  test("a photo whose tile is gone from the grid still closes", async ({ browser, page }) => {
    const { path } = await joinedEvent(browser, page, "no-tile");
    const [older, newer] = await addPhotos(page, path, 2);
    await tile(page, newer!).click();
    await expect(viewer(page)).not.toHaveClass(/flying/);
    await tile(page, newer!).evaluate((el) => el.closest("figure")!.remove());
    await swipe(page, DOWN);
    await expect(viewer(page)).toBeHidden();
    await expect(tile(page, older!)).toBeVisible();
  });

  test("a pull inside an open sheet closes the sheet and leaves the photo", async ({ browser, page }) => {
    const { path, host } = await joinedEvent(browser, page, "sheet");
    const [id] = await addPhotos(page, path, 1);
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
  });
});

test("a guest deletes their own photo, and lands on the next tile", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "delete");
  const [older, newer] = await addPhotos(page, path, 2);
  await tile(page, newer!).click();
  await page.getByRole("button", { name: "Delete photo" }).click();
  const sheet = page.locator("#delete-sheet");
  await expect(sheet).toContainText("Delete your photo?");
  await page.route("**/delete", (route) => route.abort());
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("#toast")).toHaveText("Couldn’t delete the photo.");
  await page.unroute("**/delete");
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(viewer(page)).toBeHidden();
  await expect(tile(page, newer!)).toHaveCount(0);
  await expect(tile(page, older!)).toBeFocused();
});

// Rows without files are enough, since only their place in the grid matters.
function addPhotosNewerThan(path: string, id: string, count: number) {
  runSql(`UPDATE photos SET created_at = 1000 WHERE id = '${id}'`);
  const start = randomUUID().slice(0, 30);
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${start}' || printf('%06x', i), (SELECT id FROM events WHERE share_token = '${path.split("/")[2]}'), 'Cleo', 'image/jpeg', 2000 + i FROM n`,
  );
}

test("a swipe past the photos loaded so far brings the next page", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "paging");
  const [oldest] = await addPhotos(page, path, 1);
  addPhotosNewerThan(path, oldest!, FULL_PAGE);
  await page.goto(path);
  await page.locator("#grid button.open").nth(FULL_PAGE - 1).click();
  await expect(position(page)).toHaveText(`${FULL_PAGE} of ${FULL_PAGE + 1}`);
  await expect(page.locator("#next")).toBeAttached();
  await expect(tile(page, oldest!)).toHaveCount(1);
  await expect(page.locator("#slide-next")).toBeVisible();
  await swipe(page, LEFT);
  await expect(position(page)).toHaveText(`${FULL_PAGE + 1} of ${FULL_PAGE + 1}`);
  await expectShown(page, oldest!);
});

test("the icon sits in the middle of the viewer's round close button", async ({ browser, page }) => {
  const { path } = await joinedEvent(browser, page, "icons");
  const [id] = await addPhotos(page, path, 1);
  await tile(page, id!).click();
  const circle = (await page.locator("#close").boundingBox())!;
  const icon = (await page.locator("#close svg").boundingBox())!;
  expect(icon.x + icon.width / 2).toBeCloseTo(circle.x + circle.width / 2, 0);
  expect(icon.y + icon.height / 2).toBeCloseTo(circle.y + circle.height / 2, 0);
});
