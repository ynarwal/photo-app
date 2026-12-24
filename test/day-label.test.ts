import { afterEach, describe, expect, it, vi } from "vitest";

const RealFormat = Intl.DateTimeFormat;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function dayLabelIn(timeZone: string) {
  let built = 0;
  class LocalFormat extends RealFormat {
    constructor(locale?: string, options?: Intl.DateTimeFormatOptions) {
      super(locale, { timeZone, ...options });
      built++;
    }
  }
  vi.stubGlobal("Intl", { ...Intl, DateTimeFormat: LocalFormat });
  vi.resetModules();
  const { dayLabel } = await import("../src/core/comment-format");
  return { dayLabel, formattersBuilt: () => built };
}

describe("dayLabel", () => {
  const cases: [timeZone: string, at: string, label: string][] = [
    ["UTC", "2027-06-14T23:59:59Z", "Mon 14 Jun"],
    ["UTC", "2027-06-15T00:00:00Z", "Tue 15 Jun"],
    ["Pacific/Auckland", "2027-06-14T11:59:59Z", "Mon 14 Jun"],
    ["Pacific/Auckland", "2027-06-14T12:00:00Z", "Tue 15 Jun"],
    ["Asia/Kolkata", "2027-06-14T18:30:00Z", "Tue 15 Jun"],
    ["America/Los_Angeles", "2027-01-01T07:59:59Z", "Thu 31 Dec"],
    ["America/Los_Angeles", "2027-01-01T08:00:00Z", "Fri 1 Jan"],
    ["America/Los_Angeles", "2027-03-15T06:59:59Z", "Sun 14 Mar"],
    ["America/Los_Angeles", "2027-03-15T07:00:00Z", "Mon 15 Mar"],
    ["Europe/London", "2027-09-30T23:00:00Z", "Fri 1 Oct"],
  ];

  it.each(cases)("in %s, %s is %s", async (timeZone, at, label) => {
    const { dayLabel } = await dayLabelIn(timeZone);
    expect(dayLabel(Date.parse(at))).toBe(label);
  });

  it("builds its formatter once, however many photos it labels", async () => {
    const { dayLabel, formattersBuilt } = await dayLabelIn("Pacific/Auckland");
    const labels = Array.from({ length: 120 }, (_, hour) => dayLabel(Date.parse("2027-06-14T12:00:00Z") + hour * 3600_000));
    expect(new Set(labels)).toEqual(new Set(["Tue 15 Jun", "Wed 16 Jun", "Thu 17 Jun", "Fri 18 Jun", "Sat 19 Jun"]));
    expect(formattersBuilt()).toBe(1);
  });
});
