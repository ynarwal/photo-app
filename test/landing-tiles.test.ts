import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

function tileGrid(page: string): string {
  return page.slice(page.indexOf('class="tile-grid"'), page.indexOf('class="chat"'));
}

describe("landing tiles", () => {
  it("shows eight tiles, each with a heading broken by hand", () => {
    const grid = tileGrid(landingPage(false));
    expect(grid.match(/<(div|a) class="tile[ "]/g)).toHaveLength(8);
    const headings = [...grid.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((m) => m[1]!);
    expect(headings).toHaveLength(8);
    for (const heading of headings) expect(heading).toContain("\n");
  });

  it("ends with a tile that opens the sample event", () => {
    const tiles = [...tileGrid(landingPage(false)).matchAll(/<(div|a) class="tile[ "][^>]*>/g)].map((m) => m[0]);
    expect(tiles[tiles.length - 1]).toBe('<a class="tile link" href="/demo" aria-labelledby="demo-tile-title">');
  });

  it("has one Create an event link outside the hidden sticky bar", () => {
    const page = landingPage(false);
    const withoutBar = page.replace(/<div class="sticky-bar" hidden>.*?<\/div>/, "");
    expect(withoutBar.match(/>Create an event(?:<svg.*?<\/svg>)?<\/a>/g)).toHaveLength(1);
  });
});
