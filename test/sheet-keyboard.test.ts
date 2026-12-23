import { beforeAll, describe, expect, it } from "vitest";
import { installHead } from "../src/core/html";
import { clientScriptUrl } from "../src/core/client-scripts";
import { SIGNIN_SCRIPT } from "../src/pages/signin-sheet";

type SheetKeyboard = typeof import("../src/client/_sheet-keyboard");

let sheetRoom: SheetKeyboard["sheetRoom"];

beforeAll(async () => {
  ({ sheetRoom } = await import("../src/client/_sheet-keyboard"));
});

describe("sheetRoom", () => {
  it("lifts sheets by the keyboard's height and fits them in what is left", () => {
    expect(sheetRoom(800, { height: 460, offsetTop: 0, scale: 1 })).toEqual({ keyboard: 340, visibleHeight: 460 });
  });

  it("allows for the page having scrolled up under the keyboard", () => {
    expect(sheetRoom(800, { height: 460, offsetTop: 120, scale: 1 })).toEqual({ keyboard: 220, visibleHeight: 460 });
  });

  it("still fits sheets in what is left once the page has scrolled up by the keyboard's whole height", () => {
    expect(sheetRoom(659, { height: 391, offsetTop: 268, scale: 1 })).toEqual({ keyboard: 0, visibleHeight: 391 });
  });

  it("rounds fractional viewport sizes", () => {
    expect(sheetRoom(800, { height: 459.6, offsetTop: 0, scale: 1 })).toEqual({ keyboard: 340, visibleHeight: 460 });
  });

  it("leaves sheets alone when no keyboard is open", () => {
    expect(sheetRoom(800, { height: 800, offsetTop: 0, scale: 1 })).toBeNull();
  });

  it("does not mistake a pinch zoom for a keyboard", () => {
    expect(sheetRoom(800, { height: 400, offsetTop: 200, scale: 2 })).toBeNull();
  });
});

describe("pages with sheets load the keyboard script", () => {
  const scriptUrl = clientScriptUrl("sheet-keyboard");

  it("on every page that uses the install head", () => {
    expect(String(installHead("/manifest.webmanifest"))).toContain(scriptUrl);
  });

  it("on pages with the sign-in sheet", () => {
    expect(SIGNIN_SCRIPT).toContain(scriptUrl);
  });
});
