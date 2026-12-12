import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "d".repeat(32);
const PHOTO_ID = "11111111-1111-1111-1111-111111111111";
const GATE_QUERY = /invite_only = 1|password_hash IS NOT NULL/;

afterEach(() => vi.restoreAllMocks());

describe("thumbnail queries", () => {
  it("serves a public thumbnail with one event lookup and one photo lookup", async () => {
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
    const photoQueries = queries.filter((sql) => !GATE_QUERY.test(sql));
    expect(photoQueries).toHaveLength(2);
    expect(queries.some((sql) => /sessions|photo_uploaders/.test(sql))).toBe(false);
  });
});
