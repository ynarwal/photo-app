const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
export const END_DATE_MAX_DAYS_AFTER = 14;

export type EndDateRange = { min: string; max: string };

// The days an event starting on `date` may end on, or null while the date isn't a real day.
export function endDateRange(date: string): EndDateRange | null {
  if (!DATE_PATTERN.test(date)) return null;
  const start = new Date(`${date}T00:00:00Z`);
  const isRealDay = !Number.isNaN(start.getTime()) && start.toISOString().startsWith(date);
  if (!isRealDay) return null;
  const last = new Date(start.getTime() + END_DATE_MAX_DAYS_AFTER * DAY_MS);
  return { min: date, max: last.toISOString().slice(0, 10) };
}
