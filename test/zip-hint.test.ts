import { expect, it } from "vitest";
import { zipHint } from "../src/features/event-page/client/_save-way";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) Version/17.2 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/120.0.0.0 Mobile Safari/537.36";

it("tells an iPhone where the zip goes and how to save to Photos instead", () => {
  expect(zipHint({ userAgent: IPHONE, canShareFiles: true })).toBe(
    "You get one zip file, in the Files app. To save to Photos instead, tap Select, pick up to 10 photos and tap Share.",
  );
});

it("says nothing on other devices, or on an iPhone with no Share button to point at", () => {
  expect(zipHint({ userAgent: ANDROID, canShareFiles: true })).toBe("");
  expect(zipHint({ userAgent: IPHONE, canShareFiles: false })).toBe("");
});
