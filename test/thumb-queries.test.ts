import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "d".repeat(32);
const PHOTO_ID = "11111111-1111-1111-1111-111111111111";

afterEach(() => vi.restoreAllMocks());

describe("thumbnail queries", () => {
  it("serves a public thumbnail with one query in total", async () => {
    const event = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
    )
      .bind("h@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .first<{ id: number }>();
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Ann', 'image/jpeg', ?, 1)",
    )
      .bind(PHOTO_ID, event!.id, Date.now())
      .run();
    await env.PHOTOS.put(`events/${event!.id}/${PHOTO_ID}/thumb`, new Uint8Array([1, 2, 3]));

    const prepare = vi.spyOn(env.DB, "prepare");
    const response = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos/${PHOTO_ID}/thumb`, { headers: { cookie: "guest_name=Bob" } });

    expect(response.status).toBe(200);
    const queries = prepare.mock.calls.map(([sql]) => sql);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatch(/photos/);
    expect(queries.some((sql) => /sessions|photo_uploaders/.test(sql))).toBe(false);
  });

  it("serves an unrevealed thumbnail to a co-uploader with one query", async () => {
    const event = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
    )
      .bind("h2@example.com", "Party", "2026-06-01", "e".repeat(32), Date.now())
      .first<{ id: number }>();
    const photoId = "22222222-2222-2222-2222-222222222222";
    const coUploader = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved) VALUES (?, ?, 'Ann', ?, 'image/jpeg', ?, 0)",
    )
      .bind(photoId, event!.id, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", Date.now())
      .run();
    await env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, ?)").bind(photoId, coUploader).run();
    await env.PHOTOS.put(`events/${event!.id}/${photoId}/thumb`, new Uint8Array([1, 2, 3]));

    const prepare = vi.spyOn(env.DB, "prepare");
    const cookie = `guest_name=Bob; guest_id_${"e".repeat(32)}=${coUploader}`;
    const response = await exports.default.fetch(`${ORIGIN}/e/${"e".repeat(32)}/photos/${photoId}/thumb`, { headers: { cookie } });

    expect(response.status).toBe(200);
    expect(prepare.mock.calls).toHaveLength(1);
  });
});
