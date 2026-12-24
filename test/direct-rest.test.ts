import { describe, expect, it } from "vitest";
import { createDirectRest, FIRST_REST_MS, LONGEST_REST_MS } from "../src/features/event-page/client/_direct-rest";

describe("resting from sending straight to storage", () => {
  it("ends after a while, so one dropped connection doesn't last as long as the page", () => {
    const rest = createDirectRest();
    expect(rest.isResting(0)).toBe(false);
    rest.failed(0);
    expect(rest.isResting(FIRST_REST_MS - 1)).toBe(true);
    expect(rest.isResting(FIRST_REST_MS)).toBe(false);
  });

  it("gets longer with each failure in a row, up to a limit, so a network that blocks storage is seldom tried", () => {
    const rest = createDirectRest();
    const rests: number[] = [];
    let now = 0;
    for (let i = 0; i < 8; i++) {
      rest.failed(now);
      const start = now;
      while (rest.isResting(now)) now += FIRST_REST_MS;
      rests.push(now - start);
    }
    expect(rests.slice(0, 3)).toEqual([FIRST_REST_MS, 2 * FIRST_REST_MS, 4 * FIRST_REST_MS]);
    expect(rests.at(-1)).toBe(LONGEST_REST_MS);
  });

  it("counts photos that fail together once", () => {
    const rest = createDirectRest();
    for (const now of [0, 10, 20]) rest.failed(now);
    expect(rest.isResting(FIRST_REST_MS)).toBe(false);
  });

  it("starts short again once a photo gets through", () => {
    const rest = createDirectRest();
    rest.failed(0);
    rest.failed(FIRST_REST_MS);
    rest.worked();
    expect(rest.isResting(FIRST_REST_MS + 1)).toBe(false);
    rest.failed(10 * FIRST_REST_MS);
    expect(rest.isResting(11 * FIRST_REST_MS)).toBe(false);
  });
});
