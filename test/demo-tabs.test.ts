import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { SAMPLE_KINDS, SAMPLES, demoPath, type SampleKind } from "../src/features/demo";

type Photo = (typeof SAMPLES)[SampleKind]["photos"][number];

const SORTS = {
  newest: (photos: Photo[]) => photos,
  oldest: (photos: Photo[]) => [...photos].reverse(),
  liked: (photos: Photo[]) => [...photos].sort((a, b) => b.likes - a.likes),
};

async function load(kind: SampleKind, params: Record<string, string> = {}): Promise<{ status: number; html: string }> {
  const url = new URL(demoPath(kind), "https://example.com");
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  const res = await exports.default.fetch(url);
  return { status: res.status, html: await res.text() };
}

function tabsOf(page: string): string[] {
  return [...page.matchAll(/<button type="button" class="tab[^"]*" data-album="([^"]*)"/g)].map((match) => match[1] ?? "");
}

const shownIds = (html: string) => [...html.matchAll(/class="open" data-id="([^"]+)"/g)].map((match) => match[1]);
const totalOf = (html: string) => Number(/id="grid-end"[^>]*data-total="(\d+)"/.exec(html)?.[1]);
const highlightsOf = (html: string) => /id="grid-end"[^>]*data-highlights="(\d)"/.exec(html)?.[1];

// What the page's script asks for when a tab is tapped.
function askedFor(tab: string): Record<string, string> {
  if (tab === "") return {};
  if (tab === "mine") return { mine: "1" };
  return tab === "starred" ? { starred: "1" } : { album: tab };
}

function photosIn(tab: string, photos: Photo[]): Photo[] {
  if (tab === "mine") return [];
  if (tab === "starred") return photos.filter((photo) => photo.starred);
  return tab === "" ? photos : photos.filter((photo) => photo.album === Number(tab));
}

describe.each(SAMPLE_KINDS)("the %s sample", (kind) => {
  const { photos, albums } = SAMPLES[kind];

  it("shows a tab for every view and answers each one, in every sort, with the right photos and count", async () => {
    const tabs = tabsOf((await load(kind)).html);
    expect(tabs).toEqual(["", "mine", ...(photos.some((photo) => photo.starred) ? ["starred"] : []), ...albums.map((album) => String(album.id))]);
    for (const tab of tabs) {
      for (const [sort, inOrder] of Object.entries(SORTS)) {
        const { status, html } = await load(kind, { ...askedFor(tab), sort, fragment: "1" });
        const expected = inOrder(photosIn(tab, photos)).map((photo) => photo.id);
        const view = `${tab || "all"} by ${sort}`;
        expect(status, view).toBe(200);
        expect(shownIds(html), view).toEqual(expected);
        expect(totalOf(html), view).toBe(expected.length);
        expect(html, view).not.toContain("<body");
        expect(html.includes('data-clear="sort"'), view).toBe(sort !== "newest");
      }
    }
  });

  it("filters every tab by each guest, with a chip to clear it", async () => {
    for (const guest of new Set(photos.map((photo) => photo.guest))) {
      const theirs = photos.filter((photo) => photo.guest === guest);
      for (const tab of ["", "starred", ...albums.map((album) => String(album.id))]) {
        const { html } = await load(kind, { ...askedFor(tab), by: guest, fragment: "1" });
        expect(shownIds(html), `${tab || "all"} by ${guest}`).toEqual(photosIn(tab, theirs).map((photo) => photo.id));
        expect(html).toContain('data-clear="by"');
        expect(highlightsOf(html)).toBe(theirs.some((photo) => photo.starred) ? "1" : "0");
      }
    }
  });

  it("opens whole at an address that asks for a sort, a guest or Mine, so it works without a script", async () => {
    for (const [sort, inOrder] of Object.entries(SORTS)) {
      const { html } = await load(kind, { sort });
      expect(shownIds(html), sort).toEqual(inOrder(photos).map((photo) => photo.id));
      expect(html).toContain(`aria-label="${photos.length} photos"`);
    }
    const guest = photos[0].guest;
    const theirs = photos.filter((photo) => photo.guest === guest);
    const byGuest = (await load(kind, { by: guest })).html;
    expect(shownIds(byGuest)).toEqual(theirs.map((photo) => photo.id));
    expect(byGuest).toContain(`aria-label="${theirs.length} ${theirs.length === 1 ? "photo" : "photos"}"`);
    const mine = (await load(kind, { mine: "1" })).html;
    expect(shownIds(mine)).toEqual([]);
    expect(mine).toMatch(/<p id="empty-mine">\s*Photos you add show up here/);
    expect(mine).toMatch(/<div id="empty" hidden/);
  });

  it("opens a whole album for a visitor who comes from Mine", async () => {
    const album = String(photos[0].album);
    expect(shownIds((await load(kind, { mine: "1", album, fragment: "1" })).html)).toEqual(photos.filter((photo) => String(photo.album) === album).map((photo) => photo.id));
  });

  it("offers every photo to download, whatever the page is showing", async () => {
    for (const params of [{}, { mine: "1" }, { by: photos[0].guest }]) {
      expect((await load(kind, params)).html).toContain(`id="download-sheet" class="sheet" aria-labelledby="download-title" data-count="${photos.length}"`);
    }
  });
});
