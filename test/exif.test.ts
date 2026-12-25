import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageBytes } from "./fake-images";
import { readLocation, readPhotoDetails, readTakenAt } from "../src/features/event-page/client/_exif";
import { parseCoordinates, takenAtMillis } from "../src/features/photo-files/upload";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const TOKEN = "e".repeat(32);

function ascii(text: string): number[] {
  return [...text].map((c) => c.charCodeAt(0)).concat(0);
}

// A little-endian JPEG head: IFD0 holds only the Exif pointer; the Exif IFD holds the date and optional offset.
function jpegWithExif(date: string, offset: string | null): ArrayBuffer {
  const dateBytes = ascii(date);
  const offsetBytes = offset ? ascii(offset) : [];
  const entryCount = offset ? 2 : 1;
  const exifIfdAt = 8 + 2 + 12 + 4;
  const dateAt = exifIfdAt + 2 + entryCount * 12 + 4;
  const offsetAt = dateAt + dateBytes.length;
  const u16 = (n: number) => [n & 255, n >> 8];
  const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24];
  const entry = (tag: number, count: number, value: number) => [...u16(tag), ...u16(2), ...u32(count), ...u32(value)];
  const tiff = [
    ...ascii("II").slice(0, 2), ...u16(42), ...u32(8),
    ...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(exifIfdAt), ...u32(0),
    ...u16(entryCount), ...entry(0x9003, dateBytes.length, dateAt),
    ...(offset ? entry(0x9011, offsetBytes.length, offsetAt) : []),
    ...u32(0), ...dateBytes, ...offsetBytes,
  ];
  const app1 = [...ascii("Exif"), 0, ...tiff];
  const head = [0xff, 0xd8, 0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 255, ...app1, 0xff, 0xd9];
  return new Uint8Array(head).buffer;
}

it("reads the date and treats it as UTC when there is no offset", () => {
  const taken = readTakenAt(jpegWithExif("2026:06:01 18:30:15", null));
  expect(taken).toBe(Date.UTC(2026, 5, 1, 18, 30, 15));
});

it("applies OffsetTimeOriginal when present", () => {
  expect(readTakenAt(jpegWithExif("2026:06:01 18:30:15", "+02:00"))).toBe(Date.UTC(2026, 5, 1, 16, 30, 15));
  expect(readTakenAt(jpegWithExif("2026:06:01 18:30:15", "-05:30"))).toBe(Date.UTC(2026, 5, 1, 23, 60, 15));
});

it("returns null without usable EXIF", () => {
  expect(readTakenAt(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toBeNull();
  expect(readTakenAt(jpegWithExif("not a date at all!", null))).toBeNull();
});

it("accepts times from 2000 to a day from now and nothing else", () => {
  const now = Date.UTC(2026, 5, 1);
  const DAY = 24 * 60 * 60 * 1000;
  expect(takenAtMillis(String(now - DAY), now)).toBe(now - DAY);
  expect(takenAtMillis(String(now + DAY), now)).toBe(now + DAY);
  expect(takenAtMillis(String(now + DAY + 1), now)).toBeNull();
  expect(takenAtMillis(String(Date.UTC(1999, 11, 31)), now)).toBeNull();
  expect(takenAtMillis(String(Date.UTC(2000, 0, 1)), now)).toBe(Date.UTC(2000, 0, 1));
  expect(takenAtMillis("abc", now)).toBeNull();
  expect(takenAtMillis(null, now)).toBeNull();
});

it("stores taken_at from an upload", async () => {
  await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const sendWith = async (takenAt: string | null) => {
    const body = new FormData();
    body.append("original", new File([imageBytes("image/jpeg", new TextEncoder().encode(crypto.randomUUID()))], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageBytes("image/jpeg", new TextEncoder().encode("t"))], "t.jpg", { type: "image/jpeg" }));
    if (takenAt !== null) body.append("taken_at", takenAt);
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}` } });
    const { id } = (await res.json()) as { id: string };
    return (await env.DB.prepare("SELECT taken_at FROM photos WHERE id = ?").bind(id).first<{ taken_at: number | null }>())!.taken_at;
  };
  const good = Date.UTC(2026, 5, 1, 18, 30);
  expect(await sendWith(String(good))).toBe(good);
  expect(await sendWith(null)).toBeNull();
  expect(await sendWith("5")).toBeNull();
});

type Rational = [number, number];
type Gps = { latitude: Rational[]; latitudeRef: string | null; longitude: Rational[]; longitudeRef: string | null };
type GpsJpeg = { bigEndian?: boolean; date?: string | null; valueType?: number; heicListing?: boolean };

const SYDNEY: Gps = { latitude: [[33, 1], [51, 1], [2448, 100]], latitudeRef: "S", longitude: [[151, 1], [12, 1], [5508, 100]], longitudeRef: "E" };
const NEW_YORK: Gps = { latitude: [[40, 1], [41, 1], [2136, 100]], latitudeRef: "N", longitude: [[74, 1], [2, 1], [4020, 100]], longitudeRef: "W" };

// IFD0 points at a GPS IFD, and at an Exif IFD only when there is a date.
function jpegWithGps(gps: Gps | null, { bigEndian = false, date = null, valueType = 5, heicListing = false }: GpsJpeg = {}): ArrayBuffer {
  const ordered = (bytes: number[]) => (bigEndian ? bytes.reverse() : bytes);
  const u16 = (n: number) => ordered([n & 255, n >> 8]);
  const u32 = (n: number) => ordered([n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]);
  const entry = (tag: number, type: number, count: number, value: number[]) => [...u16(tag), ...u16(type), ...u32(count), ...value];
  const rationals = (values: Rational[]) => values.flatMap(([top, bottom]) => [...u32(top), ...u32(bottom)]);
  const ifd = (entries: number[][]) => [...u16(entries.length), ...entries.flat(), ...u32(0)];
  const ifdSize = (entryCount: number) => 2 + entryCount * 12 + 4;

  const dateBytes = date ? ascii(date) : [];
  const exifAt = 8 + ifdSize((date ? 1 : 0) + (gps ? 1 : 0));
  const exifBlock = date ? [...ifd([entry(0x9003, 2, dateBytes.length, u32(exifAt + ifdSize(1)))]), ...dateBytes] : [];
  const gpsAt = exifAt + exifBlock.length;
  const refs = [gps?.latitudeRef, gps?.longitudeRef].filter((ref) => typeof ref === "string").length;
  const latitudeAt = gpsAt + ifdSize(2 + refs);
  const ref = (tag: number, text: string | null) => (text === null ? [] : [entry(tag, 2, 2, [text.charCodeAt(0), 0, 0, 0])]);
  const gpsBlock = gps
    ? [
        ...ifd([
          ...ref(1, gps.latitudeRef),
          entry(2, valueType, gps.latitude.length, u32(latitudeAt)),
          ...ref(3, gps.longitudeRef),
          entry(4, valueType, gps.longitude.length, u32(latitudeAt + gps.latitude.length * 8)),
        ]),
        ...rationals(gps.latitude),
        ...rationals(gps.longitude),
      ]
    : [];
  const pointers = [...(date ? [entry(0x8769, 4, 1, u32(exifAt))] : []), ...(gps ? [entry(0x8825, 4, 1, u32(gpsAt))] : [])];
  const tiff = [...(bigEndian ? [0x4d, 0x4d] : [0x49, 0x49]), ...u16(42), ...u32(8), ...ifd(pointers), ...exifBlock, ...gpsBlock];
  const listing = heicListing ? [...ascii("infe"), ...ascii("Exif"), 0, 0, 0, 0x29] : [];
  return new Uint8Array([0xff, 0xd8, ...listing, ...ascii("Exif"), 0, ...tiff]).buffer;
}

describe("reading where a photo was taken", () => {
  it.each([
    ["little-endian", false],
    ["big-endian", true],
  ])("reads both hemispheres from a %s file", (_, bigEndian) => {
    const south = readLocation(jpegWithGps(SYDNEY, { bigEndian }));
    expect(south?.latitude).toBeCloseTo(-33.8568, 6);
    expect(south?.longitude).toBeCloseTo(151.2153, 6);
    const west = readLocation(jpegWithGps(NEW_YORK, { bigEndian }));
    expect(west?.latitude).toBeCloseTo(40.6892667, 6);
    expect(west?.longitude).toBeCloseTo(-74.0445, 6);
  });

  it("finds the location with no date in the file, and beside one", () => {
    const withoutDate = jpegWithGps(SYDNEY);
    expect(readTakenAt(withoutDate)).toBeNull();
    expect(readLocation(withoutDate)).not.toBeNull();
    const withDate = jpegWithGps(SYDNEY, { date: "2026:06:01 18:30:15" });
    expect(readTakenAt(withDate)).toBe(Date.UTC(2026, 5, 1, 18, 30, 15));
    expect(readLocation(withDate)).not.toBeNull();
  });

  it("looks past the name a HEIC lists its Exif block under", () => {
    expect(readLocation(jpegWithGps(SYDNEY, { heicListing: true }))?.latitude).toBeCloseTo(-33.8568, 6);
  });

  it.each([
    ["little-endian", false],
    ["big-endian", true],
  ])("reads the date past that name too, in a %s file", (_, bigEndian) => {
    const heic = jpegWithGps(null, { bigEndian, date: "2026:06:01 18:30:15", heicListing: true });
    expect(readTakenAt(heic)).toBe(Date.UTC(2026, 5, 1, 18, 30, 15));
  });

  it.each<[string, Gps]>([
    ["a zero denominator", { ...SYDNEY, latitude: [[33, 1], [51, 0], [0, 1]] }],
    ["seconds of 0/0", { ...SYDNEY, longitude: [[151, 1], [12, 1], [0, 0]] }],
    ["no latitude ref", { ...SYDNEY, latitudeRef: null }],
    ["no longitude ref", { ...SYDNEY, longitudeRef: null }],
    ["a ref for the other axis", { ...SYDNEY, latitudeRef: "E" }],
    ["two values instead of three", { ...SYDNEY, latitude: [[33, 1], [51, 1]] }],
    ["a latitude past the pole", { ...SYDNEY, latitude: [[90, 1], [0, 1], [1, 1]] }],
    ["a longitude past 180", { ...SYDNEY, longitude: [[180, 1], [1, 1], [0, 1]] }],
    ["zero for both", { ...SYDNEY, latitude: [[0, 1], [0, 1], [0, 1]], longitude: [[0, 1], [0, 1], [0, 1]] }],
  ])("returns null for %s", (_, gps) => {
    expect(readLocation(jpegWithGps(gps))).toBeNull();
  });

  it("returns null for values of the wrong type, no GPS, no EXIF, and a file cut short anywhere", () => {
    expect(readLocation(jpegWithGps(SYDNEY, { valueType: 10 }))).toBeNull();
    expect(readLocation(jpegWithGps(null, { date: "2026:06:01 18:30:15" }))).toBeNull();
    expect(readLocation(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toBeNull();
    const whole = jpegWithGps(SYDNEY);
    for (let length = 0; length < whole.byteLength; length++) expect(readLocation(whole.slice(0, length))).toBeNull();
  });

  it("reads the location from a file only when asked, and the date either way", async () => {
    const file = new Blob([jpegWithGps(SYDNEY, { date: "2026:06:01 18:30:15" })]);
    const takenAt = Date.UTC(2026, 5, 1, 18, 30, 15);
    expect(await readPhotoDetails(file, false)).toEqual({ takenAt, location: null });
    expect(await readPhotoDetails(file, true)).toEqual({ takenAt, location: { latitude: expect.closeTo(-33.8568, 6), longitude: expect.closeTo(151.2153, 6) } });
  });
});

it("accepts two plain numbers in range as coordinates and nothing else", () => {
  expect(parseCoordinates("-33.856800", "151.215300")).toEqual({ latitude: -33.8568, longitude: 151.2153 });
  expect(parseCoordinates("90", "-180")).toEqual({ latitude: 90, longitude: -180 });
  expect(parseCoordinates("0", "6.5")).toEqual({ latitude: 0, longitude: 6.5 });
  const refused = [["90.1", "0"], ["1", "180.1"], ["0", "0"], ["-0.0", "0.000000"], ["1", null], [null, "1"], ["1e1", "1"], ["NaN", "1"], ["", "1"], [" 1", "1"], ["0x1", "1"], ["1,5", "1"]];
  for (const [latitude, longitude] of refused) expect(parseCoordinates(latitude, longitude)).toBeNull();
});

describe("a photo file that is damaged or cut short", () => {
  it("never throws, wherever the file ends", () => {
    const whole = new Uint8Array(jpegWithGps(SYDNEY, { date: "2026:06:01 18:30:15" }));
    for (let length = 0; length < whole.length; length++) {
      const cut = whole.slice(0, length).buffer;
      expect(() => [readTakenAt(cut), readLocation(cut)], `cut at ${length}`).not.toThrow();
    }
  });

  it("has no date when its byte order is neither of the two real ones", () => {
    const bytes = new Uint8Array(jpegWithGps(null, { bigEndian: true, date: "2026:06:01 18:30:15" }));
    expect(readTakenAt(bytes.buffer)).toBe(Date.UTC(2026, 5, 1, 18, 30, 15));
    bytes.set(ascii("XX").slice(0, 2), bytes.indexOf(0x4d));
    expect(readTakenAt(bytes.buffer)).toBeNull();
  });

  it("still uploads, with no details, when the phone can't read the file", async () => {
    const unreadable = { slice: () => ({ arrayBuffer: () => Promise.reject(new Error("NotReadableError")) }) } as unknown as Blob;
    expect(await readPhotoDetails(unreadable, true)).toEqual({ takenAt: null, location: null });
  });
});
