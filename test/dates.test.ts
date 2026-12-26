import { describe, expect, it } from "vitest";
import { daysLeft } from "../src/features/expiry";
import { formatEventDate, formatEventDates, formatExpiry } from "../src/index";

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

describe("formatEventDates", () => {
  it.each([
    { days: "one day", event_date: "2026-12-09", end_date: null, shown: "Wed 9 Dec" },
    { days: "one day in another year", event_date: "2027-02-14", end_date: null, shown: "Sun 14 Feb 2027" },
    { days: "days in one month", event_date: "2026-03-12", end_date: "2026-03-14", shown: "12 to 14 Mar" },
    { days: "days in one month of another year", event_date: "2027-03-12", end_date: "2027-03-14", shown: "12 to 14 Mar 2027" },
    { days: "days over a month's end", event_date: "2026-10-30", end_date: "2026-11-01", shown: "30 Oct to 1 Nov" },
    { days: "days over a month's end in another year", event_date: "2027-10-30", end_date: "2027-11-01", shown: "30 Oct to 1 Nov 2027" },
    { days: "days over New Year", event_date: "2026-12-30", end_date: "2027-01-02", shown: "30 Dec 2026 to 2 Jan 2027" },
    { days: "days over a New Year just gone", event_date: "2025-12-30", end_date: "2026-01-02", shown: "30 Dec 2025 to 2 Jan 2026" },
  ])("shows $days as $shown", ({ event_date, end_date, shown }) => {
    expect(formatEventDates({ event_date, end_date }, NOW)).toBe(shown);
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
    expect(daysLeft(NOW + 3 * 60 * 60 * 1000, NOW).text).toBe("Last day");
    expect(daysLeft(NOW + DAY, NOW).text).toBe("1 day left");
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
