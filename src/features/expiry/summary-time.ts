import type { EventsRow } from "../../core/db-rows.generated";
import { DAY_MS } from "../../core/event";

const HOUR_MS = 60 * 60 * 1000;
const MORNING_HOUR = 8;
// With no time zone known: the nightly run is at 03:00 UTC, so the first one past this is on the second night, the day after the event or later in every timezone.
const SUMMARY_DELAY_MS = 1.5 * DAY_MS;
// 08:00 on the day after falls between these times after the last day starts in UTC: at UTC+14 and at UTC-12.
export const EARLIEST_MORNING_MS = 18 * HOUR_MS;
export const LATEST_MORNING_MS = 44 * HOUR_MS;

type SummaryTiming = Pick<EventsRow, "event_date" | "end_date" | "created_at" | "time_zone">;

// With the host's time zone known, from 08:00 there on the day after the event's last day, which the five-minute job catches.
// Otherwise, or when the event was created after that morning, at the first nightly run a day and a half after the last day
// starts in UTC, unless the event was created after that too.
export function isSummaryDue(event: SummaryTiming, now: number, dueBy: number): boolean {
  const lastDay = event.end_date ?? event.event_date;
  const morning = event.time_zone === null ? null : morningAfter(lastDay, event.time_zone);
  const isMadeBeforeMorning = morning !== null && event.created_at < morning;
  if (isMadeBeforeMorning) return morning <= now;
  const usualTime = Date.parse(lastDay) + SUMMARY_DELAY_MS;
  return event.created_at < usualTime && usualTime <= dueBy;
}

// 08:00 in the time zone on the day after the given date, or null for a zone this runtime doesn't know.
export function morningAfter(date: string, timeZone: string): number | null {
  const wallClock = Date.parse(date) + DAY_MS + MORNING_HOUR * HOUR_MS;
  try {
    const guess = wallClock - utcOffset(timeZone, wallClock);
    return wallClock - utcOffset(timeZone, guess);
  } catch {
    return null;
  }
}

function utcOffset(timeZone: string, at: number): number {
  const format = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  const parts = format.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second")) - at;
}
