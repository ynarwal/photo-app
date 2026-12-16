import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { readTakenAt } from "../src/features/event-page/client/_exif";
import { takenAtMillis } from "../src/features/photo-files/upload";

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
    body.append("original", new File([crypto.randomUUID()], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File(["t"], "t.jpg", { type: "image/jpeg" }));
    if (takenAt !== null) body.append("taken_at", takenAt);
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", body, headers: { cookie: "guest_name=Zoe" } });
    const { id } = (await res.json()) as { id: string };
    return (await env.DB.prepare("SELECT taken_at FROM photos WHERE id = ?").bind(id).first<{ taken_at: number | null }>())!.taken_at;
  };
  const good = Date.UTC(2026, 5, 1, 18, 30);
  expect(await sendWith(String(good))).toBe(good);
  expect(await sendWith(null)).toBeNull();
  expect(await sendWith("5")).toBeNull();
});
