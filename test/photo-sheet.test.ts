import { describe, expect, it } from "vitest";
import { gapFor, layoutFor, photosAt, sampleFor, type Spot, type Tray } from "../src/features/plans/client/_photo-sheet";
import { priceList } from "../src/features/plans/tiers";

const PHONE: Tray = { width: 335, height: 149 };
const COMPUTER: Tray = { width: 709, height: 502 };
const GUESTS = priceList("usd").map((size) => size.guests);
const SAMPLES = 15;

const sheet = (tray: Tray) => GUESTS.map((guests) => ({ guests, layout: layoutFor(guests, tray) }));

function overlaps(a: Spot, b: Spot): boolean {
  const isBeside = a.x + a.side <= b.x + 0.001 || b.x + b.side <= a.x + 0.001;
  const isAbove = a.y + a.side <= b.y + 0.001 || b.y + b.side <= a.y + 0.001;
  return !isBeside && !isAbove;
}

describe.each([["a phone", PHONE], ["a computer", COMPUTER]])("the photo sheet on %s", (_, tray) => {
  it("shows one photo per guest at every size, all inside the tray and none over another", () => {
    GUESTS.forEach((guests, place) => {
      const photos = photosAt(place, sheet(tray), SAMPLES);
      expect(photos).toHaveLength(guests);
      for (const { x, y, side, shown } of photos) {
        expect(shown).toBe(1);
        expect(side).toBeGreaterThan(0);
        expect(Math.min(x, y)).toBeGreaterThanOrEqual(12 - 0.001);
        expect(x + side).toBeLessThanOrEqual(tray.width - 12 + 0.001);
        expect(y + side).toBeLessThanOrEqual(tray.height - 12 + 0.001);
      }
      const [first, ...others] = photos;
      if (first) expect(others.some((other) => overlaps(first, other))).toBe(false);
    });
  });

  it("shrinks the photos as guests are added", () => {
    const sides = GUESTS.map((guests) => layoutFor(guests, tray).side);
    expect(sides).toEqual([...sides].sort((a, b) => b - a));
    expect(new Set(sides).size).toBe(sides.length);
  });
});

describe("between two sizes", () => {
  const shownAt = (position: number) => photosAt(position, sheet(COMPUTER), SAMPLES).filter(({ shown }) => shown > 0).length;

  it("moves the photos already there before the new ones pop in, one after another", () => {
    expect(shownAt(0.2)).toBe(10);
    const counts = [0.3, 0.5, 0.7, 0.9].map(shownAt);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts[0]).toBeGreaterThan(10);
    expect(counts[0]).toBeLessThan(25);
    expect(counts.at(-1)).toBe(25);
  });

  it("meets both sizes without a jump", () => {
    GUESTS.slice(1).forEach((guests, i) => {
      const sizes = sheet(COMPUTER);
      const before = photosAt(i + 1 - 1e-6, sizes, SAMPLES);
      const on = photosAt(i + 1, sizes, SAMPLES);
      expect(before).toHaveLength(guests);
      before.forEach((photo, guest) => {
        expect(photo.x).toBeCloseTo(on[guest]?.x ?? NaN, 1);
        expect(photo.side).toBeCloseTo(on[guest]?.side ?? NaN, 1);
      });
    });
  });

  it("keeps each guest's photo the same at every size", () => {
    const sizes = sheet(COMPUTER);
    const small = photosAt(0, sizes, SAMPLES).map(({ photo }) => photo);
    expect(photosAt(GUESTS.length - 1, sizes, SAMPLES).slice(0, 10).map(({ photo }) => photo)).toEqual(small);
    expect(new Set(small).size).toBe(10);
  });
});

it("uses every sample photo about as often", () => {
  const used = Array.from({ length: 500 }, (_, guest) => sampleFor(guest, SAMPLES));
  const counts = Array.from({ length: SAMPLES }, (_, sample) => used.filter((each) => each === sample).length);
  expect(Math.min(...counts)).toBeGreaterThanOrEqual(33);
  expect(Math.max(...counts)).toBeLessThanOrEqual(34);
});

it("leaves a gap that suits the photo's size", () => {
  expect([5, 50, 500].map(gapFor)).toEqual([1, 3, 6]);
});

it("draws nothing it can't when the tray has no room yet", () => {
  const photos = photosAt(0, sheet({ width: 0, height: 0 }), SAMPLES);
  expect(photos.every(({ side }) => side === 0)).toBe(true);
});
