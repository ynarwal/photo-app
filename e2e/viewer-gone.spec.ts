import { expect, test, type Page } from "./test";
import { addPhotos, joinedEvent, tile, viewer } from "./viewer-gestures";

// A photo that somebody else deletes while it is open, with a sheet over it.

async function deleteAsHost(host: Page, path: string, id: string): Promise<void> {
  await host.goto(path);
  const status = await host.evaluate((url) => fetch(url, { method: "POST" }).then((response) => response.status), `${path}/photos/${id}/delete`);
  expect(status).toBe(204);
}

async function expectBackOnTheGrid(page: Page): Promise<void> {
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => history.state)).toBeNull();
}

for (const hasNeighbour of [true, false]) {
  test(`a photo deleted elsewhere with the delete sheet open goes away, and ${hasNeighbour ? "the one beside it stays" : "the viewer closes when nothing is left"}`, async ({ browser, page }) => {
    const { path, host } = await joinedEvent(browser, page, `gone-${hasNeighbour}`);
    const added = await addPhotos(page, path, hasNeighbour ? 2 : 1);
    const opened = added.at(-1)!;
    const neighbour = hasNeighbour ? added[0]! : null;
    await tile(page, opened).click();
    await page.locator("#delete").click();
    const sheet = page.locator("#delete-sheet");
    await expect(sheet).toContainText("Delete your photo?");
    const deletes: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/delete")) deletes.push(new URL(request.url()).pathname);
    });

    // Nothing tells the page that a photo is gone until the guest asks for something.
    await deleteAsHost(host, path, opened);
    await sheet.getByRole("button", { name: "Delete", exact: true }).click();

    await expect(sheet).toBeHidden();
    await expect(page.locator("#toast")).toHaveText("This photo has been deleted.");
    await expect(tile(page, opened)).toHaveCount(0);
    expect(deletes).toEqual([`${path}/photos/${opened}/delete`]);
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

test("a comment written about a photo that is gone is not kept for the next one", async ({ browser, page }) => {
  const { path, host } = await joinedEvent(browser, page, "gone-comment");
  const [next, opened] = await addPhotos(page, path, 2);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(path);
  await tile(page, opened!).click();
  await page.getByLabel("Add a comment").fill("What a goal");
  await deleteAsHost(host, path, opened!);
  await page.locator("#delete").click();
  await page.locator("#delete-sheet").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.locator("#toast")).toHaveText("This photo has been deleted.");
  await expect(page.locator("#full")).toHaveAttribute("src", new RegExp(next!));
  await expect(page.locator("#comment-input")).toHaveValue("");
});
