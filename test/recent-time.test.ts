import { describe, expect, it } from "vitest";
import { dayLabel, recentTime } from "../src/core/comment-format";

describe("dayLabel", () => {
  it("shows the weekday, day and month the way the rest of the app does", () => {
    expect(dayLabel(new Date(2027, 5, 14, 12).getTime())).toBe("Mon 14 Jun");
  });
});

// Local-time dates, so the tests hold in any timezone. NOW is Friday 15 Jan 2027, 9:50 pm.
const NOW = new Date(2027, 0, 15, 21, 50).getTime();
const MINUTE = 60_000;

describe("recentTime", () => {
  it("says just now inside the first minute", () => {
    expect(recentTime(NOW - 20_000, NOW)).toBe("just now");
  });

  it("counts minutes within the last hour", () => {
    expect(recentTime(NOW - 12 * MINUTE, NOW)).toBe("12 min ago");
    expect(recentTime(NOW - 59 * MINUTE, NOW)).toBe("59 min ago");
  });

  it("shows the clock time for earlier today", () => {
    expect(recentTime(new Date(2027, 0, 15, 9, 41).getTime(), NOW)).toMatch(/^9:41\s?am$/);
    expect(recentTime(new Date(2027, 0, 15, 20, 30).getTime(), NOW)).toMatch(/^8:30\s?pm$/);
  });

  it("says Yesterday for the previous calendar day", () => {
    expect(recentTime(new Date(2027, 0, 14, 23, 59).getTime(), NOW)).toBe("Yesterday");
    expect(recentTime(new Date(2027, 0, 14, 0, 5).getTime(), NOW)).toBe("Yesterday");
  });

  it("names the weekday within a week", () => {
    expect(recentTime(new Date(2027, 0, 13, 10, 0).getTime(), NOW)).toBe("Wednesday");
    expect(recentTime(new Date(2027, 0, 9, 10, 0).getTime(), NOW)).toBe("Saturday");
  });

  it("uses the short date from a week on", () => {
    expect(recentTime(new Date(2027, 0, 8, 10, 0).getTime(), NOW)).toMatch(/^(8 Jan|Jan 8)$/);
    expect(recentTime(new Date(2026, 11, 25, 10, 0).getTime(), NOW)).toMatch(/^(25 Dec 2026|Dec 25, 2026)$/);
  });
});
