import { describe, expect, it } from "vitest";
import { keyResult, mayHideBar, stopsScroll } from "../src/features/event-page/client/_viewer-bar";

function press(key: string, overrides: { isTyping?: boolean; isSheetOpen?: boolean } = {}) {
  return keyResult({ key, isTyping: false, isSheetOpen: false, ...overrides });
}

describe("keyResult", () => {
  it("shows the bar on any key, without moving to another photo", () => {
    for (const key of ["Tab", "Shift", "Enter", " ", "ArrowUp", "a"]) expect(press(key), key).toEqual({ step: 0, isBarShown: true });
  });

  it("steps with the left and right arrows and shows the bar", () => {
    expect(press("ArrowRight")).toEqual({ step: 1, isBarShown: true });
    expect(press("ArrowLeft")).toEqual({ step: -1, isBarShown: true });
  });

  it("leaves the bar alone on Escape, which closes the photo", () => {
    expect(press("Escape")).toEqual({ step: 0, isBarShown: false });
  });

  it("keeps the photo while someone types or has a sheet open", () => {
    for (const key of ["ArrowRight", "ArrowLeft"]) {
      expect(press(key, { isTyping: true })).toEqual({ step: 0, isBarShown: true });
      expect(press(key, { isSheetOpen: true })).toEqual({ step: 0, isBarShown: true });
    }
  });
});

describe("mayHideBar", () => {
  const zoomedOnPhone = { isZoomed: true, isWide: false, isHovered: false, hasFocus: false, isSheetOpen: false, isCommentsOpen: false };

  it("lets the bar hide over a zoomed photo on a phone when nobody is using it", () => {
    expect(mayHideBar(zoomedOnPhone)).toBe(true);
  });

  it("keeps the bar while the photo is whole, however long it waits", () => {
    expect(mayHideBar({ ...zoomedOnPhone, isZoomed: false })).toBe(false);
  });

  it("always keeps the bar on a computer", () => {
    expect(mayHideBar({ ...zoomedOnPhone, isWide: true })).toBe(false);
    expect(mayHideBar({ ...zoomedOnPhone, isWide: true, isZoomed: false })).toBe(false);
  });

  it("keeps the bar for a pointer, focus, a sheet or the comments", () => {
    expect(mayHideBar({ ...zoomedOnPhone, isHovered: true })).toBe(false);
    expect(mayHideBar({ ...zoomedOnPhone, hasFocus: true })).toBe(false);
    expect(mayHideBar({ ...zoomedOnPhone, isSheetOpen: true })).toBe(false);
    expect(mayHideBar({ ...zoomedOnPhone, isCommentsOpen: true })).toBe(false);
  });
});

describe("stopsScroll", () => {
  it("keeps the focused photo strip still on an arrow key that already moves a photo", () => {
    expect(stopsScroll(press("ArrowRight"), false)).toBe(true);
    expect(stopsScroll(press("ArrowLeft"), false)).toBe(true);
  });

  it("leaves other keys, typing and the browser's own shortcuts alone", () => {
    for (const key of ["ArrowUp", "ArrowDown", "Tab", " ", "Escape"]) expect(stopsScroll(press(key), false), key).toBe(false);
    expect(stopsScroll(press("ArrowLeft", { isTyping: true }), false)).toBe(false);
    expect(stopsScroll(press("ArrowLeft"), true)).toBe(false);
  });
});
