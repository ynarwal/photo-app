import { describe, expect, it } from "vitest";
import { isBarInUse, keyResult, stopsScroll } from "../src/features/event-page/client/_viewer-bar";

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

describe("isBarInUse", () => {
  const idle = { isHovered: false, hasFocus: false, isSheetOpen: false, isCommentsOpen: false };

  it("lets the bar hide when nobody is using it", () => {
    expect(isBarInUse(idle)).toBe(false);
  });

  it("keeps the bar for a pointer, focus, a sheet or the comments", () => {
    expect(isBarInUse({ ...idle, isHovered: true })).toBe(true);
    expect(isBarInUse({ ...idle, hasFocus: true })).toBe(true);
    expect(isBarInUse({ ...idle, isSheetOpen: true })).toBe(true);
    expect(isBarInUse({ ...idle, isCommentsOpen: true })).toBe(true);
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
