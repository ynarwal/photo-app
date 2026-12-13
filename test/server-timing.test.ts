import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const TOKEN = "a".repeat(32);
const PHOTO_ID = "33333333-3333-3333-3333-333333333333";

it("sends Server-Timing on photo files and the guest page", async () => {
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("h@example.com", "Timing", "2026-06-01", TOKEN, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(PHOTO_ID, event!.id, "Zoe", "image/png", Date.now())
    .run();
  await env.PHOTOS.put(`events/${event!.id}/${PHOTO_ID}/thumb`, "thumb-bytes");

  const photo = await exports.default.fetch(`https://example.com/e/${TOKEN}/photos/${PHOTO_ID}/thumb`);
  expect(photo.status).toBe(200);
  expect(photo.headers.get("server-timing")).toMatch(/^db;dur=\d+, r2;dur=\d+$/);
  await photo.arrayBuffer();

  const page = await exports.default.fetch(`https://example.com/e/${TOKEN}`);
  expect(page.status).toBe(200);
  expect(page.headers.get("server-timing")).toMatch(/^db;dur=\d+$/);
  await page.arrayBuffer();
});
