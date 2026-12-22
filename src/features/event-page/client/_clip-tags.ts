// When and where a video was taken, from the tags a phone writes in it.
import type { PhotoLocation } from "./_exif";

type RawTags = Record<string, unknown>;
export type ClipTags = { date?: Date; creationTime?: Date | null; raw?: RawTags };

const APPLE_DATE_TAG = "com.apple.quicktime.creationdate";
const APPLE_LOCATION_TAG = "com.apple.quicktime.location.ISO6709";
const ANDROID_LOCATION_TAG = "©xyz";
// ISO 6709 in decimal degrees, such as "-33.8568+151.2153+012.000/". The other forms, in minutes and seconds, have more whole digits.
const DEGREES = /([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)(?![\d.])/;
// Cameras with an unset clock write dates such as 1904 or 1970.
const EARLIEST_MS = Date.UTC(1995, 0, 1);
const DAY_MS = 24 * 60 * 60 * 1000;

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  return value instanceof Uint8Array ? String.fromCharCode(...value) : "";
}

export function clipTakenAt({ date, creationTime, raw = {} }: ClipTags, nowMs: number): number | null {
  const appleDate = new Date(textOf(raw[APPLE_DATE_TAG]).replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  const times = [appleDate, creationTime, date].map((time) => time?.getTime() ?? NaN);
  return times.find((time) => time > EARLIEST_MS && time < nowMs + DAY_MS) ?? null;
}

export function clipLocation({ raw = {} }: ClipTags): PhotoLocation | null {
  const found = DEGREES.exec(textOf(raw[APPLE_LOCATION_TAG]) || textOf(raw[ANDROID_LOCATION_TAG]));
  if (!found) return null;
  const latitude = Number(found[1]);
  const longitude = Number(found[2]);
  const isUnset = latitude === 0 && longitude === 0;
  const isOnEarth = Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  return isUnset || !isOnEarth ? null : { latitude, longitude };
}
