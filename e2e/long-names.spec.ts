import { hostEvent } from "./host-event";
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
