import { addPhoto, hostEvent } from "./host-event";
import { expect, test, type Page } from "./test";
import { runSql } from "./worker";

const PHONE = { width: 320, height: 640 };
const ONE_LONG_WORD = "Donaudampfschifffahrtsgesellschaftskapitänsgeburtstagsfeier 2027 with everyone we know";
const ORDINARY_WORDS = "Alexandrina and Bartholomew’s golden wedding anniversary garden party weekend";

type NameLayout = { pastTheEdge: number[]; brokenWords: string[] };

async function nameLayout(page: Page, selector: string): Promise<NameLayout> {
  await page.evaluate(() => document.fonts.ready);
  return page.locator(selector).last().evaluate((name) => {
    const text = name.firstChild!;
    const linesOf = (start: number, end: number) => {
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, end);
      return [...range.getClientRects()].filter((line) => line.width > 1);
    };
    const box = name.getBoundingClientRect();
    const words = [...text.textContent!.matchAll(/\S+/g)];
    return {
      pastTheEdge: linesOf(0, text.textContent!.length).map((line) => Math.max(box.left - line.left, line.right - box.right)).filter((past) => past > 1),
      brokenWords: words.filter(({ index, 0: word }) => new Set(linesOf(index, index + word.length).map((line) => Math.round(line.top))).size > 1).map(([word]) => word),
    };
  });
}

test("an event name with a word too long for the screen is never cut through a letter", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Long", viewport: PHONE });
  const places = [
    { url: `/host/events/${id}`, name: ".appbar h1" },
    { url: `/host/events/${id}/settings`, name: ".appbar h1" },
    { url: path, name: "#top h1" },
    { url: `/host/events/${id}/cards`, name: ".face h2" },
    { url: `/host/events/${id}/cards?layout=tent`, name: ".face h2" },
    { url: `/host/events/${id}/cards?layout=a4`, name: ".face h2" },
    { url: `${path}/slideshow`, name: "h1.name" },
  ];
  for (const { url, name } of places) {
    runSql(`UPDATE events SET reveal_mode = '${url.endsWith("/slideshow") ? "never" : "now"}', name = '${ONE_LONG_WORD}' WHERE id = ${id}`);
    await host.goto(url);
    expect((await nameLayout(host, name)).pastTheEdge, `${url} with a long word`).toEqual([]);
    expect(await host.evaluate(() => document.documentElement.scrollWidth), `${url} scrolls sideways`).toBeLessThanOrEqual(PHONE.width);

    runSql(`UPDATE events SET name = '${ORDINARY_WORDS}' WHERE id = ${id}`);
    await host.reload();
    expect(await nameLayout(host, name), `${url} with ordinary words`).toEqual({ pastTheEdge: [], brokenWords: [] });
  }
});

// An ellipsis isn't in the page's text, so only the picture shows whether it is whole.
async function isInkAtTheRightEdge(page: Page, selector: string): Promise<boolean> {
  const png = (await page.locator(selector).last().screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const picture = new Image();
    picture.src = `data:image/png;base64,${data}`;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(picture, 0, 0);
    const edge = context.getImageData(canvas.width - 2, 0, 2, canvas.height).data;
    const reds = edge.filter((_, i) => i % 4 === 0);
    return Math.max(...reds) - Math.min(...reds) > 60;
  }, png);
}

test("the ellipsis of a shortened event name is whole on the welcome sign and the waiting screen", async ({ browser }) => {
  const word = "Wolfeschlegelsteinhausenbergerdorffwelchevoralternwarengewissenhaftschafers und noch mehr";
  const { host, id, path } = await hostEvent(browser, { name: "Dots", settings: "reveal_mode = 'never'", viewport: PHONE });
  for (const { url, name } of [{ url: `/host/events/${id}/cards?layout=a4`, name: ".face h2" }, { url: `${path}/slideshow`, name: "h1.name" }]) {
    for (const length of [60, 66, 72, 84]) {
      runSql(`UPDATE events SET name = '${word.slice(0, length)}' WHERE id = ${id}`);
      await host.goto(url);
      await host.evaluate(() => document.fonts.ready);
      expect(await isInkAtTheRightEdge(host, name), `${url} with ${length} letters`).toBe(false);
    }
  }
});

const LONG_ALBUM = "Rechtsschutzversicherungsgesellschaften und Gäste";

async function expectChosenAlbumTabToFit(page: Page) {
  const tab = page.locator("#tabs").getByRole("button", { name: LONG_ALBUM, exact: true, pressed: true });
  await expect.poll(() => tab.evaluate((el) => {
    const bar = el.closest("#tabs")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return Math.max(bar.left - box.left, box.right - bar.right);
  })).toBeLessThanOrEqual(1);
  const { textOverflow, isShortened } = await tab.evaluate((el) => ({ textOverflow: getComputedStyle(el).textOverflow, isShortened: el.scrollWidth > el.clientWidth }));
  expect({ textOverflow, isShortened }).toEqual({ textOverflow: "ellipsis", isShortened: true });
}

test("an album tab with a long name fits in the bar when chosen, for a new album and after a reload", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Albums", photos: 1, viewport: PHONE });
  await host.goto(path);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "New album" }).click();
  await host.getByLabel("Album name").fill(LONG_ALBUM);
  await host.getByRole("button", { name: "Create album" }).click();
  await expectChosenAlbumTabToFit(host);

  await host.reload();
  await host.locator("#tabs").getByRole("button", { name: LONG_ALBUM, exact: true }).click();
  await expectChosenAlbumTabToFit(host);
});

test("a held photo's row keeps the photo, a long guest name and the stamp side by side", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Held", viewport: PHONE });
  for (const guest of ["Maximiliana Wolfeschlegelsteinhausen-Bergerdorff", "Donaudampfschifffahrtsgesellschaftskapitan"]) {
    runSql(`UPDATE photos SET held = 1 WHERE id = '${addPhoto(id, guest)}'`);
  }
  await host.goto(`/host/events/${id}`);
  await expect(host.locator(".held-photo")).toHaveCount(2);
  await host.evaluate(() => document.fonts.ready);
  for (const row of await host.locator(".held-photo").all()) {
    const { photo, words, stamp } = await row.evaluate((el) => {
      const name = el.querySelector("span")!;
      const text = document.createRange();
      text.selectNodeContents(name);
      const [photo, words, stamp] = [el.querySelector("img")!, text, el.querySelector(".held-stamp")!].map((part) => part.getBoundingClientRect().toJSON());
      return { photo, words, stamp };
    });
    expect(words.left, "the name starts beside the photo").toBeGreaterThanOrEqual(photo.right);
    expect(words.right, "the name ends before the stamp").toBeLessThanOrEqual(stamp.left);
    expect(stamp.top, "the stamp is beside the photo").toBeLessThan(photo.bottom);
  }
});
