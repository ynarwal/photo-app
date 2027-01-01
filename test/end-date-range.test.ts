import { describe, expect, it } from "vitest";
import { endDateRange } from "../src/client/_end-date-range";
import { endDateRange as serverEndDateRange } from "../src/features/host-home/event-dates";

describe("the days the end date picker offers", () => {
  it.each([
    { date: "2027-06-10", min: "2027-06-10", max: "2027-06-24" },
    { date: "2027-06-20", min: "2027-06-20", max: "2027-07-04" },
    { date: "2027-12-25", min: "2027-12-25", max: "2028-01-08" },
    { date: "2028-02-20", min: "2028-02-20", max: "2028-03-05" },
  ])("runs from $min to $max for an event on $date, in the browser and on the server", ({ date, min, max }) => {
    expect(endDateRange(date)).toEqual({ min, max });
    expect(serverEndDateRange(date)).toEqual({ min, max });
  });

  it.each(["", "2027-02-30", "10/06/2027", "2027-6-10"])("offers every day while the date is %j", (date) => {
    expect(endDateRange(date)).toBeNull();
    expect(serverEndDateRange(date)).toEqual({});
  });
});
