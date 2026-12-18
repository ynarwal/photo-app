import { describe, expect, it } from "vitest";
import { saysLoadFailed, withoutComment, withPosted } from "../src/features/event-page/client/_comment-list";

const FIRST = { id: 1, body: "First" };
const MINE = { id: 2, body: "Mine" };

describe("comments posted while the list is loading", () => {
  it("stay when the list was read before they were saved", () => {
    expect(withPosted([], [MINE])).toEqual([MINE]);
    expect(withPosted([FIRST], [MINE])).toEqual([FIRST, MINE]);
  });

  it("show once when the list already has them", () => {
    expect(withPosted([FIRST, MINE], [MINE])).toEqual([FIRST, MINE]);
  });

  it("leave a list alone when nothing was posted", () => {
    expect(withPosted([FIRST], [])).toEqual([FIRST]);
  });
});

describe("a deleted comment", () => {
  it("stays gone when the list loads later", () => {
    const posted = withoutComment([MINE, { id: 3, body: "Mine too" }], MINE.id);
    expect(withPosted([FIRST], posted)).toEqual([FIRST, { id: 3, body: "Mine too" }]);
  });
});

describe("saying the comments did not load", () => {
  it("happens every time someone opens the comments", () => {
    expect(saysLoadFailed({ isAskedFor: true, hasSaidSo: false })).toBe(true);
    expect(saysLoadFailed({ isAskedFor: true, hasSaidSo: true })).toBe(true);
  });

  it("happens once for loads that start by themselves, so stepping through photos doesn't nag", () => {
    expect(saysLoadFailed({ isAskedFor: false, hasSaidSo: false })).toBe(true);
    expect(saysLoadFailed({ isAskedFor: false, hasSaidSo: true })).toBe(false);
  });
});
