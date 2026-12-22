import { expect, it } from "vitest";
import { clipLocation, clipTakenAt } from "../src/features/event-page/client/_clip-tags";

const NOW = Date.UTC(2026, 11, 22);
const FILMED = Date.UTC(2026, 5, 1, 10);
const at = (text: string) => clipLocation({ raw: { "com.apple.quicktime.location.ISO6709": text } });

it("takes an iPhone's own date first, with its time zone", () => {
  const creationTime = new Date(FILMED + 9000);
  expect(clipTakenAt({ creationTime, raw: { "com.apple.quicktime.creationdate": "2026-06-01T20:00:00+1000" } }, NOW)).toBe(FILMED);
  expect(clipTakenAt({ creationTime }, NOW)).toBe(FILMED + 9000);
  expect(clipTakenAt({ date: new Date(FILMED) }, NOW)).toBe(FILMED);
});

it("ignores dates from a clock that was never set, or that runs ahead", () => {
  expect(clipTakenAt({}, NOW)).toBeNull();
  expect(clipTakenAt({ creationTime: null }, NOW)).toBeNull();
  expect(clipTakenAt({ creationTime: new Date(0), date: new Date(FILMED) }, NOW)).toBe(FILMED);
  expect(clipTakenAt({ creationTime: new Date(NOW + 7 * 24 * 3600_000) }, NOW)).toBeNull();
  expect(clipTakenAt({ raw: { "com.apple.quicktime.creationdate": "soon" } }, NOW)).toBeNull();
});

it("reads where a video was taken, from an iPhone or an Android", () => {
  expect(at("-33.8568+151.2153+012.000/")).toEqual({ latitude: -33.8568, longitude: 151.2153 });
  const androidBytes = new Uint8Array([0, 18, 0x15, 0xc7, ...new TextEncoder().encode("+37.4219-122.0840/")]);
  expect(clipLocation({ raw: { "©xyz": androidBytes } })).toEqual({ latitude: 37.4219, longitude: -122.084 });
  expect(clipLocation({ raw: { "©xyz": "+37.4219-122.0840/" } })).toEqual({ latitude: 37.4219, longitude: -122.084 });
});

it("gives no place for a missing, empty or impossible one", () => {
  expect(clipLocation({})).toBeNull();
  expect(at("+00.0000+000.0000/")).toBeNull();
  expect(at("+95.0000+010.0000/")).toBeNull();
  expect(at("-3351.4080+15112.9180/")).toBeNull();
  expect(at("home")).toBeNull();
});
