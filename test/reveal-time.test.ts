import { beforeAll, describe, expect, it } from "vitest";

type RevealTime = typeof import("../src/client/_reveal-time");

let friendlyTime: RevealTime["friendlyTime"];
let reloadWaitMs: RevealTime["reloadWaitMs"];

beforeAll(async () => {
  ({ friendlyTime, reloadWaitMs } = await import("../src/client/_reveal-time"));
});

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const NOW = new Date(2026, 5, 10, 12, 0, 0);

function at(offsetMs: number): Date {
  return new Date(NOW.getTime() + offsetMs);
}

function clock(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function localDay(dayOffset: number, hour: number, minute: number): Date {
  return new Date(2026, 5, 10 + dayOffset, hour, minute);
}

describe("friendlyTime", () => {
  it("counts single minutes", () => {
    expect(friendlyTime(at(MINUTE), NOW)).toBe("in 1 minute");
    expect(friendlyTime(at(1), NOW)).toBe("in 1 minute");
  });

  it("rounds partial minutes up", () => {
    expect(friendlyTime(at(MINUTE + 1), NOW)).toBe("in 2 minutes");
    expect(friendlyTime(at(30 * MINUTE), NOW)).toBe("in 30 minutes");
    expect(friendlyTime(at(59 * MINUTE), NOW)).toBe("in 59 minutes");
  });

  it("switches to hours at 60 minutes", () => {
    expect(friendlyTime(at(59 * MINUTE + 1), NOW)).toBe("in 1 hour");
    expect(friendlyTime(at(HOUR), NOW)).toBe("in 1 hour");
  });

  it("rounds hours to the nearest and stops after 3", () => {
    expect(friendlyTime(at(89 * MINUTE), NOW)).toBe("in 1 hour");
    expect(friendlyTime(at(90 * MINUTE), NOW)).toBe("in 2 hours");
    expect(friendlyTime(at(3 * HOUR), NOW)).toBe("in 3 hours");
    expect(friendlyTime(at(3 * HOUR + 29 * MINUTE), NOW)).toBe("in 3 hours");
  });

  it("falls back to today at the time beyond 3 hours", () => {
    const later = localDay(0, 23, 45);
    expect(friendlyTime(later, NOW)).toBe(`today at ${clock(later)}`);
    const justOver = at(3 * HOUR + 30 * MINUTE);
    expect(friendlyTime(justOver, NOW)).toBe(`today at ${clock(justOver)}`);
  });

  it("says today for a time already past", () => {
    const past = localDay(0, 9, 5);
    expect(friendlyTime(past, NOW)).toBe(`today at ${clock(past)}`);
    expect(friendlyTime(NOW, NOW)).toBe(`today at ${clock(NOW)}`);
    const justPast = at(-1);
    expect(friendlyTime(justPast, NOW)).toBe(`today at ${clock(justPast)}`);
  });

  it("says yesterday's times with the short date", () => {
    const yesterday = localDay(-1, 18, 0);
    const day = yesterday.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    expect(friendlyTime(yesterday, NOW)).toBe(`${day} at ${clock(yesterday)}`);
  });

  it("says tomorrow from midnight onward", () => {
    const earlyTomorrow = localDay(1, 0, 0);
    expect(friendlyTime(earlyTomorrow, NOW)).toBe(`tomorrow at ${clock(earlyTomorrow)}`);
    const lateTomorrow = localDay(1, 23, 59);
    expect(friendlyTime(lateTomorrow, NOW)).toBe(`tomorrow at ${clock(lateTomorrow)}`);
  });

  it("says tomorrow when now is late in the evening and the time is soon after midnight", () => {
    const lateNow = localDay(0, 23, 0);
    const reveal = localDay(1, 8, 30);
    expect(friendlyTime(reveal, lateNow)).toBe(`tomorrow at ${clock(reveal)}`);
  });

  it("names the weekday for 2 to 6 days ahead", () => {
    for (const days of [2, 6]) {
      const reveal = localDay(days, 10, 30);
      const weekday = reveal.toLocaleDateString(undefined, { weekday: "long" });
      expect(friendlyTime(reveal, NOW)).toBe(`${weekday} at ${clock(reveal)}`);
    }
  });

  it("uses the short date from 7 days ahead", () => {
    for (const days of [7, 40]) {
      const reveal = localDay(days, 10, 30);
      const date = reveal.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      expect(friendlyTime(reveal, NOW)).toBe(`${date} at ${clock(reveal)}`);
    }
  });
});

describe("reloadWaitMs", () => {
  const SLACK = 1000;
  const MAX_TIMER = 2 ** 31 - 1;

  it("waits until a second after the reveal", () => {
    expect(reloadWaitMs(10_000, 4_000)).toBe(6_000 + SLACK);
  });

  it("waits the slack when the reveal is this very moment", () => {
    expect(reloadWaitMs(5_000, 5_000)).toBe(SLACK);
  });

  it("waits the last millisecond of slack", () => {
    expect(reloadWaitMs(5_000, 5_000 + SLACK - 1)).toBe(1);
  });

  it("is zero once the slack has passed", () => {
    expect(reloadWaitMs(5_000, 5_000 + SLACK)).toBe(0);
    expect(reloadWaitMs(5_000, 99_000)).toBe(0);
  });

  it("caps a far-off reveal at the longest timer", () => {
    expect(reloadWaitMs(MAX_TIMER + 5_000, 0)).toBe(MAX_TIMER);
    expect(reloadWaitMs(MAX_TIMER - SLACK, 0)).toBe(MAX_TIMER);
    expect(reloadWaitMs(MAX_TIMER - SLACK - 1, 0)).toBe(MAX_TIMER - 1);
  });
});
