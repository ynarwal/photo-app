import { beforeAll, describe, expect, it } from "vitest";

type SheetSwipe = typeof import("../src/features/event-page/client/_sheet-swipe");

let dragOffset: SheetSwipe["dragOffset"];
let shouldCloseSheet: SheetSwipe["shouldCloseSheet"];

beforeAll(async () => {
  ({ dragOffset, shouldCloseSheet } = await import("../src/features/event-page/client/_sheet-swipe"));
});

describe("dragOffset", () => {
  it("follows the finger downwards", () => {
    expect(dragOffset(1)).toBe(1);
    expect(dragOffset(42)).toBe(42);
  });

  it("stays put at zero and for upward drags", () => {
    expect(dragOffset(0)).toBe(0);
    expect(dragOffset(-1)).toBe(0);
    expect(dragOffset(-200)).toBe(0);
  });
});

describe("shouldCloseSheet", () => {
  it("closes after a drag of more than 60 pixels", () => {
    expect(shouldCloseSheet(61, false)).toBe(true);
    expect(shouldCloseSheet(500, false)).toBe(true);
  });

  it("snaps back at exactly 60 pixels or less", () => {
    expect(shouldCloseSheet(60, false)).toBe(false);
    expect(shouldCloseSheet(59, false)).toBe(false);
    expect(shouldCloseSheet(0, false)).toBe(false);
    expect(shouldCloseSheet(-100, false)).toBe(false);
  });

  it("snaps back when the gesture was cancelled, however far it went", () => {
    expect(shouldCloseSheet(61, true)).toBe(false);
    expect(shouldCloseSheet(500, true)).toBe(false);
  });
});
