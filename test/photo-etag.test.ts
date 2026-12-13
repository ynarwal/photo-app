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

  const changed = await exports.default.fetch(`https://example.com/e/${TOKEN}/photos/${PHOTO_ID}/thumb`, {
    headers: { "if-none-match": '"someotheretag"' },
  });
  expect(changed.status).toBe(200);
  expect(await changed.text()).toBe("thumb-bytes");
});

it("sends a noindex header with photo, thumbnail, display and zip responses", async () => {
  const token = "d".repeat(32);
  const eventId = await makeEvent(token);
  const id = "33333333-3333-3333-3333-333333333333";
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, eventId, "Zoe", "image/png", Date.now())
    .run();
  for (const kind of ["original", "thumb", "display"]) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, kind);

  for (const kind of ["original", "thumb", "display"]) {
    const res = await exports.default.fetch(`https://example.com/e/${token}/photos/${id}/${kind}`);
    expect(res.status, kind).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBe("noindex, noimageindex");
    await res.arrayBuffer();
  }
  const zip = await exports.default.fetch(`https://example.com/e/${token}/photos.zip`);
  expect(zip.status).toBe(200);
  expect(zip.headers.get("x-robots-tag")).toBe("noindex, noimageindex");
  await zip.arrayBuffer();
});

it("sends content-length equal to the stored size for a thumbnail and an original", async () => {
  const token = "c".repeat(32);
  const eventId = await makeEvent(token);
  const id = "44444444-4444-4444-4444-444444444444";
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, eventId, "Zoe", "image/png", Date.now())
    .run();
  await env.PHOTOS.put(`events/${eventId}/${id}/original`, "o".repeat(1234));
  await env.PHOTOS.put(`events/${eventId}/${id}/thumb`, "t".repeat(56));

  const sizes = { original: 1234, thumb: 56 };
  for (const kind of ["original", "thumb"] as const) {
    const res = await exports.default.fetch(`https://example.com/e/${token}/photos/${id}/${kind}`);
    expect(res.status, kind).toBe(200);
    expect(res.headers.get("content-length"), kind).toBe(String(sizes[kind]));
    expect((await res.arrayBuffer()).byteLength, kind).toBe(sizes[kind]);
  }
});
