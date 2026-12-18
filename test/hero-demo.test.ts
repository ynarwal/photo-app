import { describe, expect, it } from "vitest";
import { FORMATIONS, SAMPLES, SAMPLE_KINDS, dealPhotos } from "../src/features/demo";
import { TOUR_EVERY_MS, atRest, filledNews, frameCount, isMoving, isOnTable, liftedSize, secondsSince, shapeNews, slide, tourStops } from "../src/features/demo/client/_hero-demo";
import { landingPage } from "../src/pages/landing";

const PLACE = { x: 10, y: 20, size: 12, turn: 0, squash: 1 };
const FRAME = 1 / 60;

function table(page: string): string {
  return page.slice(page.indexOf('<div class="table"'), page.indexOf('<div class="table-foot"'));
}

describe("a photo sliding to its place", () => {
  it("gets there within a second and a half and then stops", () => {
    const to = { x: 80, y: 60, size: 11, turn: 30, squash: 0.5 };
    let photo = atRest(PLACE);
    expect(isMoving(slide(photo, to, FRAME))).toBe(true);
    for (let frame = 0; frame < 90; frame += 1) photo = slide(photo, to, FRAME);
    for (const part of ["x", "y", "size", "turn", "squash"] as const) expect(photo[part], part).toBeCloseTo(to[part], 0);
    expect(isMoving(photo)).toBe(false);
  });

  it("turns the short way round", () => {
    const photo = slide(atRest({ ...PLACE, turn: 350 }), { ...PLACE, turn: 5 }, FRAME);
    expect(photo.turn).toBeGreaterThan(350);
  });

  it("doesn't jump after a long pause between frames", () => {
    const to = { ...PLACE, x: 100 };
    expect(slide(atRest(PLACE), to, 30)).toEqual(slide(atRest(PLACE), to, 0.032));
  });

  it("counts no time, never less, for a frame that began before the click it draws", () => {
    expect(secondsSince(1000, 1500)).toBe(0.5);
    expect(secondsSince(1000, 1000)).toBe(0);
    expect(secondsSince(1000, 984)).toBe(0);
  });

  it("grows as the pointer nears it, but stays where it is so it can be clicked", () => {
    expect(liftedSize(PLACE, null)).toBe(12);
    expect(liftedSize(PLACE, { x: 10, y: 20 })).toBeGreaterThan(liftedSize(PLACE, { x: 14, y: 20 }));
    expect(liftedSize(PLACE, { x: 60, y: 20 })).toBe(12);
  });

  it("counts as dropped in only when it is let go over the table", () => {
    const size = { width: 110, height: 100 };
    expect(isOnTable({ x: 55, y: 50 }, size)).toBe(true);
    expect(isOnTable({ x: -2, y: 101 }, size)).toBe(true);
    expect(isOnTable({ x: 55, y: 130 }, size)).toBe(false);
    expect(isOnTable({ x: -20, y: 50 }, size)).toBe(false);
  });
});

describe("what the table says", () => {
  it("writes counts like the guest page", () => {
    expect(frameCount(1)).toEqual({ digits: "001", label: "1 photo" });
    expect(frameCount(12)).toEqual({ digits: "012", label: "12 photos" });
    expect(frameCount(1204).digits).toBe("1204");
  });

  it("tells screen readers what is on the table, and that their own photo stays with them", () => {
    expect(shapeNews("Lisbon trip", 20)).toBe("Lisbon trip: 20 photos on the table and one gap.");
    expect(filledNews(24, false)).toBe("The photo filled the gap. 24 photos on the table.");
    expect(filledNews(24, true)).toBe("The photo filled the gap. 24 photos on the table. Yours stays on your device.");
  });

  it("tours every kind once and ends where it began, slowly enough to look at each", () => {
    expect(tourStops(["a", "b", "c", "d"], "a")).toEqual(["b", "c", "d", "a"]);
    expect(tourStops(["a", "b", "c", "d"], "c")).toEqual(["d", "a", "b", "c"]);
    expect(TOUR_EVERY_MS).toBeGreaterThanOrEqual(4000);
  });
});

describe("the table before any script runs", () => {
  const page = landingPage(false);

  it("lays out each kind's shape with only its own photos, and says what is missing", () => {
    for (const kind of SAMPLE_KINDS) {
      const html = landingPage(false, undefined, kind);
      const { count } = FORMATIONS[kind];
      const prints = [...table(html).matchAll(/<div class="snap" data-close-up="\d" style="--x:[\d.]+;--y:[\d.]+;[^"]+"><span><img src="([^"]+)\/thumb"/g)].map((match) => match[1]!);
      expect(prints, kind).toHaveLength(count);
      const own = new Set(SAMPLES[kind].photos.map(({ id }) => id));
      for (const src of prints) expect(own.has(src.split("/").at(-1)!), src).toBe(true);
      expect(table(html)).toContain(`data-shape="${kind}"`);
      expect(html).toContain(`id="counter" role="img" aria-label="${count - 1} photos">0${count - 1}</span>`);
      expect(html).toContain(`>${SAMPLES[kind].gap} Drop yours in.</p>`);
    }
  });

  it("fills the gap without scripts, and hides the controls that need them", () => {
    expect(table(page)).toMatch(/<noscript><div class="snap"[^>]*>.*?<\/div><\/noscript>/);
    expect(table(page)).toMatch(/<button type="button" id="add" aria-label="Add a photo to the gap" data-needs-script hidden /);
    for (const part of ['class="hero-kinds"', 'class="table-says"', 'class="hand"']) expect(page).toContain(`${part} data-needs-script hidden>`);
    expect(page).toContain(`document.querySelectorAll(".hero [data-needs-script]")`);
  });

  it("repeats no id, and hides the sketch from screen readers but not the button", () => {
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]!);
    expect(new Set(ids).size).toBe(ids.length);
    expect(page).toContain('<svg class="sketches" viewBox="0 0 110 100" aria-hidden="true">');
    for (const kind of SAMPLE_KINDS) expect(page).toContain(`<g class="sketch-${kind}">`);
  });

  it("offers the three newest photos to drop in", () => {
    const loose = [...page.matchAll(/class="loose" data-src="([^"]+)" aria-label="([^"]+)"/g)].map((match) => [match[1]!, match[2]!]);
    const { toSend } = dealPhotos(SAMPLES.wedding.photos);
    expect(loose).toEqual(toSend.map(({ id }, i) => [`/e/demo/photos/${id}`, `Add photo ${i + 1} of 3`]));
  });

  it("says a visitor's own photo stays on their device, beside the button, and has nowhere to send it", () => {
    expect(page).toMatch(/Use your own<\/button>\s*<p class="own-note">It stays on your device\.<\/p>/);
    const hand = page.slice(page.indexOf('class="hand"'), page.indexOf('id="hero-news"'));
    expect(hand).not.toContain("<form");
    expect(hand).not.toMatch(/ name="/);
  });
});
