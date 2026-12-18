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
    ["UTC", "2027-06-14T23:59:59Z", "MON 14 JUN"],
    ["UTC", "2027-06-15T00:00:00Z", "TUE 15 JUN"],
    ["Pacific/Auckland", "2027-06-14T11:59:59Z", "MON 14 JUN"],
    ["Pacific/Auckland", "2027-06-14T12:00:00Z", "TUE 15 JUN"],
    ["Asia/Kolkata", "2027-06-14T18:30:00Z", "TUE 15 JUN"],
    ["America/Los_Angeles", "2027-01-01T07:59:59Z", "THU 31 DEC"],
    ["America/Los_Angeles", "2027-01-01T08:00:00Z", "FRI 1 JAN"],
    ["America/Los_Angeles", "2027-03-15T06:59:59Z", "SUN 14 MAR"],
    ["America/Los_Angeles", "2027-03-15T07:00:00Z", "MON 15 MAR"],
    ["Europe/London", "2027-09-30T23:00:00Z", "FRI 1 OCT"],
  ];

  it.each(cases)("in %s, %s is %s", async (timeZone, at, label) => {
    const { dayLabel } = await dayLabelIn(timeZone);
    expect(dayLabel(Date.parse(at))).toBe(label);
  });

  it("builds its formatter once, however many photos it labels", async () => {
    const { dayLabel, formattersBuilt } = await dayLabelIn("Pacific/Auckland");
    const labels = Array.from({ length: 120 }, (_, hour) => dayLabel(Date.parse("2027-06-14T12:00:00Z") + hour * 3600_000));
    expect(new Set(labels)).toEqual(new Set(["TUE 15 JUN", "WED 16 JUN", "THU 17 JUN", "FRI 18 JUN", "SAT 19 JUN"]));
    expect(formattersBuilt()).toBe(1);
  });
});
