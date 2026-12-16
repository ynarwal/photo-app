import { describe, expect, it } from "vitest";
import { shiftHours } from "../src/features/host-event-page/client/_hours";

function hoursWith(utcHour: number, n: number): number[] {
  const hours = new Array<number>(24).fill(0);
  hours[utcHour] = n;
  return hours;
}

describe("shiftHours", () => {
  it("leaves buckets alone at zero offset", () => {
    expect(shiftHours(hoursWith(9, 4), 0)).toEqual(hoursWith(9, 4));
  });

  it("moves buckets later for a positive offset, wrapping past midnight", () => {
    expect(shiftHours(hoursWith(9, 4), 10 * 60)).toEqual(hoursWith(19, 4));
    expect(shiftHours(hoursWith(20, 4), 10 * 60)).toEqual(hoursWith(6, 4));
  });

  it("moves buckets earlier for a negative offset, wrapping before midnight", () => {
    expect(shiftHours(hoursWith(22, 3), -7 * 60)).toEqual(hoursWith(15, 3));
    expect(shiftHours(hoursWith(2, 3), -7 * 60)).toEqual(hoursWith(19, 3));
  });
});
