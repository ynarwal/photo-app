import { describe, expect, it } from "vitest";
import { withPosted } from "../src/features/event-page/client/_comment-list";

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
