import { env } from "cloudflare:test";
import { beforeAll, expect, it } from "vitest";
import { requestCountingRows } from "./rows-read";

const TOKEN = "7".repeat(32);
const EVENT = `https://example.com/e/${TOKEN}`;
const GUEST = { cookie: "guest_name=Zoe" };
const PHOTOS = 500;
const MAX_ROWS = 30;

const photoId = (n: number): string => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

beforeAll(async () => {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("h@example.com", "Big", "2026-06-01", TOKEN, Date.now())
    .first<{ id: number }>();
  await env.DB.batch(
    Array.from({ length: PHOTOS }, (_, n) =>
      env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Ana', 'image/jpeg', ?, 1)").bind(photoId(n), event!.id, 1000 + n),
    ),
  );
});

it("checks for new photos without reading the ones the phone already has", async () => {
  const res = await requestCountingRows(`${EVENT}/slideshow/photos?after=${photoId(PHOTOS - 3)}`, GUEST);
  const { photos } = JSON.parse(res.body) as { photos: { id: string }[] };
  expect(photos.map((photo) => photo.id)).toEqual([photoId(PHOTOS - 2), photoId(PHOTOS - 1)]);
  expect(res.rowsRead).toBeLessThan(MAX_ROWS);
});

it("still lists every photo when the phone has none", async () => {
  const res = await requestCountingRows(`${EVENT}/slideshow/photos`, GUEST);
  expect((JSON.parse(res.body) as { photos: unknown[] }).photos).toHaveLength(PHOTOS);
});

it("builds an arrived photo's tile without reading the rest of the event", async () => {
  const res = await requestCountingRows(`${EVENT}?fragment=1&ids=${photoId(7)}`, GUEST);
  expect(res.status).toBe(200);
  expect(res.body).toContain(photoId(7));
  expect(res.body).not.toContain(photoId(8));
  expect(res.rowsRead).toBeLessThan(MAX_ROWS);
});
