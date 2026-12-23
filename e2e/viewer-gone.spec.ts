import { expect, test, type Page } from "./test";
import { addClip } from "./clips";
import { joinedEvent, tile, video, viewer } from "./viewer-video";
import { distinct, runSql } from "./worker";

// A photo or video that somebody else deletes while it is open, often with a sheet over it.

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function addPhoto(page: Page, path: string): Promise<string> {
  await page.goto(path);
  const count = await page.locator("#grid button.open").count();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(count + 1);
  await page.goto(path);
  return (await page.locator("#grid button.open").first().getAttribute("data-id"))!;
}

async function deleteAsHost(host: Page, path: string, id: string): Promise<void> {
  await host.goto(path);
  const status = await host.evaluate((url) => fetch(url, { method: "POST" }).then((response) => response.status), `${path}/photos/${id}/delete`);
  expect(status).toBe(204);
}

// Keeps the video from arriving until it is let through, by when it may be gone.
async function holdVideos(page: Page): Promise<() => void> {
  let letThrough = () => {};
  const held = new Promise<void>((resolve) => {
    letThrough = resolve;
  });
  await page.route("**/clip", async (route) => {
    await held;
    await route.continue();
  });
  return letThrough;
}

async function expectBackOnTheGrid(page: Page): Promise<void> {
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => history.state)).toBeNull();
}

for (const kind of ["photo", "video"] as const) {
  for (const hasNeighbour of [true, false]) {
    test(`a ${kind} deleted elsewhere with the delete sheet open goes away, and ${hasNeighbour ? "the one beside it stays" : "the viewer closes when nothing is left"}`, async ({ browser, page }) => {
      const { path, host } = await joinedEvent(browser, page, `gone-${kind}-${hasNeighbour}`);
      const neighbour = hasNeighbour ? await addPhoto(page, path) : null;
      const opened = kind === "photo" ? await addPhoto(page, path) : await addClip(page, path);
      const letVideosThrough = await holdVideos(page);
      await page.goto(path);
      await tile(page, opened).click();
      await page.locator("#delete").click();
      const sheet = page.locator("#delete-sheet");
      await expect(sheet).toContainText(`Delete your ${kind}?`);
      const deletes: string[] = [];
      page.on("request", (request) => {
        if (request.url().endsWith("/delete")) deletes.push(new URL(request.url()).pathname);
      });

      await deleteAsHost(host, path, opened);
      letVideosThrough();
      // Nothing tells the page that a photo is gone until the guest asks for something.
      if (kind === "photo") await sheet.getByRole("button", { name: "Delete", exact: true }).click();

      await expect(sheet).toBeHidden();
      await expect(page.locator("#toast")).toHaveText(`This ${kind} has been deleted.`);
      await expect(tile(page, opened)).toHaveCount(0);
      expect(deletes).toEqual(kind === "photo" ? [`${path}/photos/${opened}/delete`] : []);
      if (neighbour === null) {
        await expectBackOnTheGrid(page);
        return;
      }
      await expect(viewer(page)).toBeVisible();
      await expect(page.locator("#position")).toHaveText("1 of 1");
      await expect(page.locator("#full")).toHaveAttribute("src", new RegExp(neighbour));
      expect((await page.request.get(`${path}/photos/${neighbour}/thumb`)).status()).toBe(200);
      await page.goBack();
      await expectBackOnTheGrid(page);
    });
  }
}

test("a video deleted elsewhere closes the host's album sheet, and the photo beside it joins no album", async ({ browser, page }) => {
  const { path, host } = await joinedEvent(browser, page, "gone-album");
  const neighbour = await addPhoto(page, path);
  const opened = await addClip(page, path);
  runSql(`INSERT INTO albums (event_id, name, created_at) SELECT id, 'Ceremony', 0 FROM events WHERE share_token = '${path.split("/")[2]}'`);
  const letVideosThrough = await holdVideos(host);
  await host.goto(path);
  await tile(host, opened).click();
  await host.locator("#more-btn").click();
  await host.locator("#more-sheet").getByRole("button", { name: "Add to album" }).click();
  await expect(host.locator("#album-pick-sheet")).toBeVisible();
  await deleteOwn(page, path, opened);
  letVideosThrough();
  await expect(host.locator("#album-pick-sheet")).toBeHidden();
  await expect(viewer(host)).toBeVisible();
  await expect(host.locator("#full")).toHaveAttribute("src", new RegExp(neighbour));
  await expect(host.locator("#grid figure")).toHaveCount(1);
  await expect(host.locator("#grid figure")).not.toHaveAttribute("data-album", /[0-9]/);
});

test("the only video, deleted elsewhere with a sheet open, leaves the grid with no step back left over", async ({ browser, page }) => {
  const { path, host } = await joinedEvent(browser, page, "gone-only");
  const opened = await addClip(page, path);
  const letVideosThrough = await holdVideos(host);
  await host.goto(path);
  await tile(host, opened).click();
  await host.locator("#more-btn").click();
  await expect(host.locator("#more-sheet")).toBeVisible();
  await deleteOwn(page, path, opened);
  letVideosThrough();
  await expect(host.locator("#toast")).toHaveText("This video has been deleted.");
  await expectBackOnTheGrid(host);
  await expect(host).toHaveURL(new RegExp(`${path}$`));
});

test("a comment written about a video that is gone is not kept for the next one", async ({ browser, page }) => {
  const { path, host } = await joinedEvent(browser, page, "gone-comment");
  const next = await addClip(page, path);
  const opened = await addClip(page, path);
  const letVideosThrough = await holdVideos(page);
  await page.goto(path);
  await tile(page, opened).click();
  await page.locator("#comments-btn").click();
  await page.getByLabel("Add a comment").fill("What a goal");
  await deleteAsHost(host, path, opened);
  letVideosThrough();
  await expect(video(page, next)).toHaveCount(1);
  await expect(page.locator("#comments-panel")).not.toHaveClass(/open/);
  await expect(page.locator("#comment-input")).toHaveValue("");
});

async function deleteOwn(page: Page, path: string, id: string): Promise<void> {
  const status = await page.evaluate((url) => fetch(url, { method: "POST" }).then((response) => response.status), `${path}/photos/${id}/delete`);
  expect(status).toBe(204);
}
