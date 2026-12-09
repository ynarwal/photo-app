import { describe, expect, it } from "vitest";
import { formatEventDate, formatExpiry } from "../src/index";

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
