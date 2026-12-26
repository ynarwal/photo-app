import { DAY_MS } from "../../core/event";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const END_DATE_MAX_DAYS_AFTER = 14;

// endDate is the last day, and null for an event on one day.
export type EventDates = { date: string; endDate: string | null };
export type DateProblem = { field: "date" | "end_date"; error: string };

export function isRealDate(text: string): boolean {
  if (!DATE_PATTERN.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export function parseEventDates(date: string, endDate: string): EventDates | DateProblem {
  if (!isRealDate(date)) return { field: "date", error: "Please enter a valid event date." };
  if (endDate === "" || endDate === date) return { date, endDate: null };
  if (!isRealDate(endDate)) return { field: "end_date", error: "Please enter a valid end date." };
  const daysAfter = (Date.parse(endDate) - Date.parse(date)) / DAY_MS;
  if (daysAfter < 0) return { field: "end_date", error: "The event can’t end before it starts." };
  if (daysAfter > END_DATE_MAX_DAYS_AFTER) return { field: "end_date", error: `The event can end up to ${END_DATE_MAX_DAYS_AFTER} days after it starts.` };
  return { date, endDate };
}
