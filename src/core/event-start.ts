import { DAY_MS, type EventRow } from "./event";
import { formatEventDate, formatEventDates } from "./html";

// Counted back from midnight UTC, so the evening before is covered in every time zone.
export const OPENS_BEFORE_MS = DAY_MS;
// What the host can add before the event starts, to try it out.
export const TRY_OUT_PHOTOS = 10;
// The most photos an event can hold while its host can still change its dates.
export const MOVABLE_PHOTOS = 100;

// Counts a clip as 10 photos, like the plan's photo limit, but stops once there are more than `most`, as every request may ask.
export function photosUpToSql(most: number): string {
  return `(SELECT COUNT(*) + 9 * COUNT(duration_ms) FROM (SELECT duration_ms FROM photos WHERE event_id = events.id LIMIT ${most + 1}))`;
}

// photos_so_far is null when a guest's request didn't count, because the event's date has come.
export type StartColumns = Pick<EventRow, "event_date"> & { photos_so_far: number | null };

// Until an event starts, only its host can add photos. One that already holds more than the host could try out has started, whatever its date.
export function hasStarted({ event_date, photos_so_far }: StartColumns, now = Date.now()): boolean {
  const isBeforeOpening = now < Date.parse(event_date) - OPENS_BEFORE_MS;
  const isPastTryingOut = photos_so_far !== null && photos_so_far > TRY_OUT_PHOTOS;
  return !isBeforeOpening || isPastTryingOut;
}

export const DATES_FIXED_MESSAGE = `This event has more than ${MOVABLE_PHOTOS} photos, so its dates are fixed.`;

export function areDatesFixed({ photos_so_far }: { photos_so_far: number }): boolean {
  return photos_so_far > MOVABLE_PHOTOS;
}

type Dated = Pick<EventRow, "event_date" | "end_date">;

export function startWords(event: Dated, now = Date.now()): string {
  const dates = formatEventDates(event, now);
  return event.end_date === null ? `Starts ${dates}.` : `Runs from ${dates}.`;
}

// The guest page's script knows a refusal like the next two by how it begins (NOT_STARTED_WORDS in its _send-photo.ts).
export function notStartedMessage(event: Dated, now = Date.now()): string {
  return `This event hasn’t started. It starts ${formatEventDate(event.event_date, now)}, and you can add photos from the day before.`;
}

const CHANGE_DATE_HINT = "To add more now, change the date to today in Edit event.";

export function triedOutMessage(event: Dated, now = Date.now()): string {
  return `This event hasn’t started, so it holds up to ${TRY_OUT_PHOTOS} photos. It starts ${formatEventDate(event.event_date, now)}. ${CHANGE_DATE_HINT}`;
}

// Begins differently, as there can still be room for a few photos.
export function noTryOutRoomForClipMessage(event: Dated, now = Date.now()): string {
  return `A video counts as ${TRY_OUT_PHOTOS} photos, and this event holds up to ${TRY_OUT_PHOTOS} until it starts ${formatEventDate(event.event_date, now)}. ${CHANGE_DATE_HINT}`;
}
