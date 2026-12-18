import { describe, expect, it } from "vitest";
import { AT_REST, FORMATIONS, SAMPLES, SAMPLE_KINDS, photoFor, routeLine, type Place } from "../src/features/demo";
import { TABLE } from "../src/features/demo/formations";

const MOMENTS = [0, 0.3, 1, 2.2, 3.4, 5, AT_REST];

function places(kind: (typeof SAMPLE_KINDS)[number], seconds: number): Place[] {
  const { count, at } = FORMATIONS[kind];
  return Array.from({ length: count }, (_, index) => at(index, seconds));
}

describe("the shapes the landing page's photos make", () => {
  it("keeps every photo on the table, at every moment", () => {
    for (const kind of SAMPLE_KINDS) {
      for (const seconds of MOMENTS) {
        for (const { x, y, size, turn, squash } of places(kind, seconds)) {
          expect(x > 2 && x < TABLE.width - 2 && y > 2 && y < TABLE.height - 2, `${kind} at ${seconds}s: ${x}, ${y}`).toBe(true);
          expect(size > 9 && size < 15 && Number.isFinite(turn) && squash > 0 && squash <= 1, kind).toBe(true);
        }
      }
    }
  });

  it("leaves one gap inside each shape, big enough to tap on a 320px phone", () => {
    for (const kind of SAMPLE_KINDS) {
      const { count, gap, at } = FORMATIONS[kind];
      expect(gap >= 0 && gap < count, kind).toBe(true);
      const tapTarget = at(gap, AT_REST).size * 1.6 * (280 / TABLE.width);
      expect(tapTarget, kind).toBeGreaterThanOrEqual(43);
      expect(at(gap, AT_REST).squash, kind).toBeGreaterThan(0.9);
    }
  });

  it("gives each kind of event a shape of its own", () => {
    const shapes = SAMPLE_KINDS.map((kind) => JSON.stringify(places(kind, AT_REST).map(({ x, y }) => [Math.round(x), Math.round(y)])));
    expect(new Set(shapes).size).toBe(SAMPLE_KINDS.length);
  });

  it("links two rings of twelve for a wedding", () => {
    const rings = places("wedding", AT_REST);
    const radius = (place: Place, centre: number) => Math.hypot(place.x - centre, place.y - 50);
    for (const place of rings.slice(0, 12)) expect(radius(place, 37)).toBeCloseTo(27);
    for (const place of rings.slice(12)) expect(radius(place, 73)).toBeCloseTo(27);
    expect(Math.min(...rings.slice(12).map(({ x }) => x))).toBeLessThan(Math.max(...rings.slice(0, 12).map(({ x }) => x)));
  });

  it("stacks a birthday cake with the missing photo as the middle candle", () => {
    const cake = places("birthday", AT_REST);
    const rows = new Map<number, number>();
    for (const { y } of cake.slice(0, 21)) rows.set(y, (rows.get(y) ?? 0) + 1);
    expect([...rows.values()]).toEqual([9, 7, 5]);
    expect(cake[FORMATIONS.birthday.gap]!.x).toBe(TABLE.width / 2);
    expect(Math.min(...cake.map(({ y }) => y))).toBe(cake[FORMATIONS.birthday.gap]!.y);
  });

  it("walks a trip from the bottom to the last stop at the top, along the drawn line", () => {
    const trip = places("trip", AT_REST);
    const heights = trip.map(({ y }) => y);
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
    expect(FORMATIONS.trip.gap).toBe(trip.length - 1);
    expect(routeLine()).toMatch(/^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+){60}$/);
    expect(new Set(places("trip", 0).map(({ x, y }) => `${x},${y}`)).size).toBe(1);
  });

  it("spins the mirror ball, with photos narrowing toward its edges", () => {
    const ball = places("work", AT_REST);
    const widestRow = ball.slice(12, 21);
    const widths = widestRow.map(({ squash }) => squash);
    expect(widths.indexOf(Math.max(...widths))).toBe(4);
    expect(widths[0]).toBeLessThan(0.3);
    expect(places("work", 1)[16]!.x).not.toBeCloseTo(ball[16]!.x);
  });

  it("runs a race one lap round the track and back to the finish line", () => {
    const start = places("race", 0);
    const finish = places("race", AT_REST);
    start.forEach((place, i) => {
      expect(place.x).toBeCloseTo(finish[i]!.x);
      expect(place.y).toBeCloseTo(finish[i]!.y);
    });
    const gap = finish[FORMATIONS.race.gap]!;
    expect({ x: gap.x, y: gap.y }).toEqual({ x: TABLE.width / 2, y: Math.max(...finish.map(({ y }) => y)) });
    expect(places("race", 1.7)[0]!.y).toBeLessThan(50);
  });

  it("seats a conference in three curved rows, with the empty seat front and centre", () => {
    const seats = places("conference", AT_REST);
    const gap = seats[FORMATIONS.conference.gap]!;
    expect(gap.x).toBeCloseTo(TABLE.width / 2);
    const middleOfRow = [seats[3]!, seats[11]!, seats[19]!].map(({ y }) => y);
    expect(middleOfRow).toEqual([...middleOfRow].sort((a, b) => a - b));
    expect(seats[0]!.y).toBeLessThan(gap.y);
  });

  it("hangs a street party's photos in three sagging strings that settle after the gust", () => {
    const flags = places("street", AT_REST);
    for (const string of [flags.slice(0, 8), flags.slice(8, 16), flags.slice(16)]) {
      expect(string[3]!.y).toBeGreaterThan(string[0]!.y);
      expect(string[4]!.y).toBeGreaterThan(string[7]!.y);
    }
    const tilt = (seconds: number) => Math.abs(places("street", seconds)[3]!.turn - flags[3]!.turn);
    expect(Math.max(tilt(0.3), tilt(0.8))).toBeGreaterThan(2);
    expect(tilt(30)).toBeLessThan(0.1);
  });

  it("never lays a photo on its side once it is still", () => {
    for (const kind of SAMPLE_KINDS) for (const { turn } of places(kind, AT_REST)) expect(Math.abs(turn), kind).toBeLessThanOrEqual(45.001);
  });

  it("shows every photo before repeating one, and then as a close-up", () => {
    for (const kind of SAMPLE_KINDS) {
      const { length } = SAMPLES[kind].photos;
      const first = Array.from({ length }, (_, index) => photoFor(index, length));
      expect(new Set(first.map(({ photo }) => photo)).size, kind).toBe(length);
      expect(first.every(({ closeUp }) => closeUp === 0), kind).toBe(true);
      expect(photoFor(length, length)).toEqual({ photo: photoFor(0, length).photo, closeUp: 1 });
    }
  });
});
