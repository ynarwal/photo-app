import { describe, expect, it } from "vitest";
import { type Around, DISPLAY_RETRIES, DISPLAY_RETRY_MS, needsFullSize, photosToFetch, pressedFetch, retryAfterFailure, slideFetch } from "../src/features/event-page/client/_viewer-loading";

function around(overrides: Partial<Around>): Around {
  return { centre: "p5", before: "p4", after: "p6", beyondBefore: "p3", beyondAfter: "p7", isGoingBack: false, ...overrides };
}

describe("photosToFetch", () => {
  it("fetches the centre photo first, then the neighbours, then the one ahead", () => {
    expect(photosToFetch(around({}))).toEqual([
      { slot: "centre", id: "p5", priority: "high" },
      { slot: "prev", id: "p4", priority: "low" },
      { slot: "next", id: "p6", priority: "low" },
      { slot: "ahead", id: "p7", priority: "low" },
    ]);
  });

  // #1010: the photo being looked at must not compete with neighbours that may never be opened.
  it("fetches only the centre photo at high priority", () => {
    const high = photosToFetch(around({})).filter((fetch) => fetch.priority === "high");
    expect(high).toEqual([{ slot: "centre", id: "p5", priority: "high" }]);
  });

  it("warms the photo two back when going back", () => {
    const ahead = photosToFetch(around({ isGoingBack: true })).find((fetch) => fetch.slot === "ahead");
    expect(ahead).toEqual({ slot: "ahead", id: "p3", priority: "low" });
  });

  it("leaves out neighbours that don't exist", () => {
    const fetches = photosToFetch(around({ before: null, beyondBefore: null, after: null, beyondAfter: null }));
    expect(fetches).toEqual([{ slot: "centre", id: "p5", priority: "high" }]);
  });

  it("warms nothing when there is no photo two ahead in the direction of travel", () => {
    const slots = photosToFetch(around({ beyondAfter: null })).map((fetch) => fetch.slot);
    expect(slots).toEqual(["centre", "prev", "next"]);
  });
});

describe("slideFetch and pressedFetch", () => {
  it("fetches a neighbour slide at low priority", () => {
    expect(slideFetch("next", "p9")).toEqual({ slot: "next", id: "p9", priority: "low" });
  });

  it("leaves a pressed tile at the browser's default priority", () => {
    expect(pressedFetch("p2")).toEqual({ slot: "pressed", id: "p2", priority: "auto" });
  });
});

describe("retryAfterFailure", () => {
  it("retries the display copy once, after a wait", () => {
    expect(DISPLAY_RETRIES).toBe(1);
    expect(DISPLAY_RETRY_MS).toBe(2000);
    expect(retryAfterFailure(DISPLAY_RETRIES)).toEqual({ retriesLeft: 0, waitMs: 2000 });
  });

  it("gives up once the retries are used", () => {
    expect(retryAfterFailure(0)).toBe("give up");
    expect(retryAfterFailure(-1)).toBe("give up");
  });

  it("counts down from more than one retry", () => {
    expect(retryAfterFailure(2)).toEqual({ retriesLeft: 1, waitMs: 2000 });
  });
});

describe("needsFullSize", () => {
  const screen = { isCoarsePointer: false, width: 1000, height: 800, pixelRatio: 2 };

  it("loads the original on a screen bigger than the display copy", () => {
    expect(needsFullSize(screen)).toBe(true);
  });

  it("keeps the display copy on a phone", () => {
    expect(needsFullSize({ ...screen, isCoarsePointer: true })).toBe(false);
  });

  it("keeps the display copy when it is big enough, measured on the long side", () => {
    expect(needsFullSize({ ...screen, width: 800, height: 1600, pixelRatio: 1 })).toBe(false);
    expect(needsFullSize({ ...screen, width: 1601, height: 400, pixelRatio: 1 })).toBe(true);
    expect(needsFullSize({ ...screen, width: 400, height: 1601, pixelRatio: 1 })).toBe(true);
    expect(needsFullSize({ ...screen, width: 801, height: 400, pixelRatio: 2 })).toBe(true);
  });
});
