import { describe, expect, it } from "vitest";
import { clipWaitMs } from "../src/features/slideshow/client/_clip-time";

describe("how long the slideshow waits for a clip", () => {
  it("is what is left of it, and a little more for a slow connection", () => {
    expect(clipWaitMs(12, 0)).toBe(17_000);
    expect(clipWaitMs(12, 9)).toBe(8_000);
  });

  it("is short when the clip's length isn't known", () => {
    expect(clipWaitMs(NaN, 0)).toBe(5_000);
    expect(clipWaitMs(Infinity, 3)).toBe(5_000);
  });
});
