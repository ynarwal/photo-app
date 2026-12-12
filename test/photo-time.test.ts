import { describe, expect, it } from "vitest";
import { photoTime } from "../src/comment-format";

const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);

describe("photoTime", () => {
  it("says just now inside the first minute", () => {
    expect(photoTime(NOW - 20_000, NOW)).toBe("just now");
  });

  it("counts minutes within the last hour", () => {
    expect(photoTime(NOW - 5 * 60_000, NOW)).toBe("5 min ago");
    expect(photoTime(NOW - 59 * 60_000, NOW)).toBe("59 min ago");
  });

  it("shows the weekday and clock time from an hour on", () => {
    expect(photoTime(NOW - 60 * 60_000, NOW)).toMatch(/^\w{3},? \d{1,2}:\d{2}/);
  });
});
