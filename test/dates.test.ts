import { describe, expect, it } from "vitest";
import { daysLeft, keptDaysLeft } from "../src/features/expiry";
import { formatEventDate, formatExpiry } from "../src/index";
import { untilEvent } from "../src/core/html";

const NOW = Date.UTC(2026, 11, 9, 15, 0);
const DAY = 24 * 60 * 60 * 1000;

describe("formatEventDate", () => {
  it("omits the year in the current year", () => {
    expect(formatEventDate("2026-12-09", NOW)).toBe("Wed 9 Dec");
  });
  it("adds the year for other years", () => {
    expect(formatEventDate("2027-02-14", NOW)).toBe("Sun 14 Feb 2027");
  });
});

describe("untilEvent", () => {
  it("says today, tomorrow, or the number of days", () => {
    expect(untilEvent("2026-12-09", NOW)).toBe("today");
    expect(untilEvent("2026-12-10", NOW)).toBe("tomorrow");
    expect(untilEvent("2026-12-21", NOW)).toBe("in 12 days");
  });
  it("is null for past events", () => {
    expect(untilEvent("2026-12-08", NOW)).toBeNull();
  });
});

describe("daysLeft and formatExpiry", () => {
  it("show the same number at every time of day", () => {
    const expiresAt = Date.UTC(2027, 2, 10, 12, 0);
    for (const hour of [0, 1, 11, 12, 13, 23]) {
      const now = Date.UTC(2026, 11, 9, hour, 30);
      const band = daysLeft(expiresAt, now).text.match(/\d+/)![0];
      const line = formatExpiry(expiresAt, now).match(/\d+/)![0];
      expect(band).toBe(line);
    }
  });
  it("agree on today and tomorrow", () => {
    expect(daysLeft(NOW + 3 * 60 * 60 * 1000, NOW).text).toBe("0 days left");
    expect(daysLeft(NOW + DAY, NOW).text).toBe("1 day left");
  });
  it("tells the host how long the event is kept", () => {
    expect(keptDaysLeft(NOW + DAY, NOW).text).toBe("Kept 1 more day");
    expect(keptDaysLeft(NOW + 90 * DAY, NOW).text).toBe("Kept 90 more days");
    expect(keptDaysLeft(NOW, NOW).text).toBe("Last day");
  });
});

describe("formatExpiry", () => {
  it("says today for 0 days", () => {
    expect(formatExpiry(NOW + 3 * 60 * 60 * 1000, NOW)).toBe('<span class="warn">Expires today</span>');
  });
  it("says tomorrow for 1 day", () => {
    expect(formatExpiry(NOW + DAY, NOW)).toBe('<span class="warn">Expires tomorrow</span>');
  });
  it("warns under 14 days only", () => {
    expect(formatExpiry(NOW + 13 * DAY, NOW)).toBe('<span class="warn">Expires in 13 days</span>');
    expect(formatExpiry(NOW + 14 * DAY, NOW)).toBe("Expires in 14 days");
  });
  it("counts 90 days", () => {
    expect(formatExpiry(NOW + 90 * DAY, NOW)).toBe("Expires in 90 days");
  });
});
