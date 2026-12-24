import { describe, expect, it } from "vitest";
import { isBackVisit, isOldCopy } from "../src/client/_history-visit";

describe("coming back to the event with Back or Forward", () => {
  it("shows an old copy when nothing came over the network", () => {
    expect(isOldCopy({ type: "back_forward", transferSize: 0 })).toBe(true);
    expect(isOldCopy({ type: "back_forward", transferSize: 9615 })).toBe(false);
  });

  it("is not how a link or a reload opens it", () => {
    for (const type of ["navigate", "reload", "prerender"]) {
      expect(isBackVisit({ type, transferSize: 0 })).toBe(false);
      expect(isOldCopy({ type, transferSize: 0 })).toBe(false);
    }
    expect(isOldCopy(undefined)).toBe(false);
  });
});
