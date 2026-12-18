import { describe, expect, it } from "vitest";
import { isBandCompact } from "../src/features/event-page/client/_band";
import { BOTTOM_BAR_SCREEN, FLOATING_BAR_SCREEN, LAPTOP_SCREEN, SHORT_SCREEN } from "../src/features/event-page/short-screen";

type Screen = [width: number, height: number];

const PORTRAIT_PHONES: Screen[] = [[320, 568], [360, 740], [390, 844], [430, 932], [480, 1040]];
const PORTRAIT_PHONES_WITH_KEYBOARD: Screen[] = [[320, 260], [360, 240], [412, 380], [480, 450]];
const LANDSCAPE_PHONES: Screen[] = [[568, 320], [640, 300], [844, 390], [932, 430]];
const BIGGER_SCREENS: Screen[] = [[768, 1024], [1024, 768], [1280, 720], [1366, 620], [1920, 1080]];

function matches(query: string, [width, height]: Screen): boolean {
  return query.split(", ").some((part) =>
    [...part.matchAll(/\((min|max)-(width|height): (\d+)px\)/g)].every(([, limit, side, px]) => {
      const size = side === "width" ? width : height;
      return limit === "min" ? size >= Number(px) : size <= Number(px);
    }),
  );
}

describe("short screens", () => {
  it.each(LANDSCAPE_PHONES)("counts a %i by %i phone on its side, with the floating buttons", (...screen) => {
    expect(matches(SHORT_SCREEN, screen)).toBe(true);
    expect(matches(FLOATING_BAR_SCREEN, screen)).toBe(true);
    expect(matches(BOTTOM_BAR_SCREEN, screen)).toBe(false);
    expect(matches(LAPTOP_SCREEN, screen)).toBe(false);
  });

  it.each([...PORTRAIT_PHONES, ...PORTRAIT_PHONES_WITH_KEYBOARD])("keeps the bottom bar on a %i by %i upright phone, even with the keyboard open", (...screen) => {
    expect(matches(SHORT_SCREEN, screen)).toBe(false);
    expect(matches(FLOATING_BAR_SCREEN, screen)).toBe(false);
    expect(matches(BOTTOM_BAR_SCREEN, screen)).toBe(true);
  });

  it.each(BIGGER_SCREENS)("leaves a %i by %i tablet or laptop as it was", (...screen) => {
    const isWide = screen[0] >= 900;
    expect(matches(SHORT_SCREEN, screen)).toBe(false);
    expect(matches(FLOATING_BAR_SCREEN, screen)).toBe(isWide);
    expect(matches(LAPTOP_SCREEN, screen)).toBe(isWide);
    expect(matches(BOTTOM_BAR_SCREEN, screen)).toBe(!isWide);
  });
});

describe("the shrinking header", () => {
  it("shrinks past 80px and grows back only near the top", () => {
    expect(isBandCompact({ isCompact: false, scrolledPx: 80, isShortScreen: false })).toBe(false);
    expect(isBandCompact({ isCompact: false, scrolledPx: 81, isShortScreen: false })).toBe(true);
    expect(isBandCompact({ isCompact: true, scrolledPx: 8, isShortScreen: false })).toBe(true);
    expect(isBandCompact({ isCompact: true, scrolledPx: 7, isShortScreen: false })).toBe(false);
  });

  it("stays full on a short screen, where it scrolls away", () => {
    expect(isBandCompact({ isCompact: false, scrolledPx: 900, isShortScreen: true })).toBe(false);
    expect(isBandCompact({ isCompact: true, scrolledPx: 900, isShortScreen: true })).toBe(false);
  });
});
