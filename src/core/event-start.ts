import { DAY_MS, type EventRow } from "./event";
import { formatEventDate, formatEventDates } from "./html";

// Counted back from midnight UTC, so the evening before is covered in every time zone.
export const OPENS_BEFORE_MS = DAY_MS;
// What an event holds before it starts, from its host and guests together, so they can try it out.
export const TRY_OUT_PHOTOS = 10;
// The most photos an event can hold while its host can still change its dates.
export const MOVABLE_PHOTOS = 100;

// Counts a clip as 10 photos, like the plan's photo limit, but stops once there are more than `most`, as every request may ask.
export function photosUpToSql(most: number): string {
  return `(SELECT COUNT(*) + 9 * COUNT(duration_ms) FROM (SELECT duration_ms FROM photos WHERE event_id = events.id LIMIT ${most + 1}))`;
}

// photos_so_far is null when a guest's request didn't count, because the event's date has come.
export type StartColumns = Pick<EventRow, "event_date"> & { photos_so_far: number | null };

// Until an event starts, it takes only a few photos. One that already holds more has started, whatever its date.
export function hasStarted({ event_date, photos_so_far }: StartColumns, now = Date.now()): boolean {
  const isBeforeOpening = now < Date.parse(event_date) - OPENS_BEFORE_MS;
  const isPastTryingOut = photos_so_far !== null && photos_so_far > TRY_OUT_PHOTOS;
  return !isBeforeOpening || isPastTryingOut;
}

// "trying" while an event that hasn't started still has room for a photo, "waiting" once it has none.
export type StartStage = "trying" | "waiting" | "started";

export function startStage(event: StartColumns, now = Date.now()): StartStage {
  if (hasStarted(event, now)) return "started";
  return (event.photos_so_far ?? 0) < TRY_OUT_PHOTOS ? "trying" : "waiting";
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

const CHANGE_DATE_HINT = "To add more now, change the date to today in Edit event.";

// The guest page's script knows this refusal by how it begins (NOT_STARTED_WORDS in its _send-photo.ts).
export function triedOutMessage(event: Dated, isHost: boolean, now = Date.now()): string {
  const starts = `This event hasn’t started, so it holds up to ${TRY_OUT_PHOTOS} photos. It starts ${formatEventDate(event.event_date, now)}`;
  return isHost ? `${starts}. ${CHANGE_DATE_HINT}` : `${starts}, and you can add photos from the day before.`;
}

// Begins differently, as there can still be room for a few photos.
export function noTryOutRoomForClipMessage(event: Dated, isHost: boolean, now = Date.now()): string {
  const limit = `A video counts as ${TRY_OUT_PHOTOS} photos, and this event holds up to ${TRY_OUT_PHOTOS} until it starts ${formatEventDate(event.event_date, now)}.`;
  return `${limit} ${isHost ? CHANGE_DATE_HINT : "You can add videos from the day before."}`;
}
