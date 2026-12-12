import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const TOKEN = "e".repeat(32);
const OTHER_TOKEN = "f".repeat(32);
const PHOTO_ID = "22222222-2222-2222-2222-222222222222";

async function makeEvent(token: string): Promise<number> {
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("h@example.com", "Etag", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return event!.id;
}

it("answers a repeat thumbnail request with 304 and hides it from strangers", async () => {
  const eventId = await makeEvent(TOKEN);
  await makeEvent(OTHER_TOKEN);
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(PHOTO_ID, eventId, "Zoe", "image/png", Date.now())
    .run();
  await env.PHOTOS.put(`events/${eventId}/${PHOTO_ID}/thumb`, "thumb-bytes");

  const first = await exports.default.fetch(`https://example.com/e/${TOKEN}/photos/${PHOTO_ID}/thumb`);
  const etag = first.headers.get("etag");
  expect(first.status).toBe(200);
  expect(etag).toBeTruthy();
  await first.arrayBuffer();

  const repeat = await exports.default.fetch(`https://example.com/e/${TOKEN}/photos/${PHOTO_ID}/thumb`, {
    headers: { "if-none-match": etag! },
  });
  expect(repeat.status).toBe(304);
  expect(await repeat.text()).toBe("");

  const stranger = await exports.default.fetch(`https://example.com/e/${OTHER_TOKEN}/photos/${PHOTO_ID}/thumb`, {
    headers: { "if-none-match": etag! },
  });
  expect(stranger.status).toBe(404);
});
