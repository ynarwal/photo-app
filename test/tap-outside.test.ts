import { describe, expect, it } from "vitest";
import { isOutside } from "../src/client/_tap-outside";

const SHEET = { left: 0, top: 400, right: 390, bottom: 800 };

describe("isOutside", () => {
  it("keeps the sheet open for a tap on its edge or the space between its buttons", () => {
    expect(isOutside(SHEET, { x: 5, y: 600 })).toBe(false);
    expect(isOutside(SHEET, { x: 0, y: 400 })).toBe(false);
    expect(isOutside(SHEET, { x: 390, y: 800 })).toBe(false);
  });

  it.each([{ x: 200, y: 399 }, { x: 200, y: 801 }, { x: -1, y: 600 }, { x: 391, y: 600 }])("closes it for a tap at $x, $y on the dimmed page", (tap) => {
    expect(isOutside(SHEET, tap)).toBe(true);
  });
});
