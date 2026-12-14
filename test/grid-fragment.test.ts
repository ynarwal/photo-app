import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "7".repeat(32);

describe("grid fragment", () => {
  it("returns only the chips and the tiles for the asked view", async () => {
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
    for (const [id, guest, at] of [["7-a", "Ann", 1000], ["7-b", "Bob", 2000]] as const) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, 'image/jpeg', ?)")
        .bind(id, event!.id, guest, at)
        .run();
    }

    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?fragment=1&by=Ann&sort=oldest`, { headers: { cookie: "guest_name=Zoe" } });
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).not.toContain("<html");
    expect(body).toContain('data-clear="by"');
    expect(body).toContain('data-clear="sort"');
    expect(body).toContain("photos/7-a/thumb");
    expect(body).toMatch(/<img src="[^"]*photos\/7-a\/thumb"[^>]*decoding="async"/);
    expect(body).not.toContain("photos/7-b/thumb");
  });

  it("returns only an album's photos, paged like All photos", async () => {
    const token = "8".repeat(32);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Ceremony', 0) RETURNING id").bind(event!.id).first<{ id: number }>();
    for (const [id, albumId, at] of [["8-a", album!.id, 1000], ["8-b", null, 2000], ["8-c", album!.id, 3000], ["8-d", album!.id, 4000]] as const) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, album_id) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)")
        .bind(id, event!.id, at, albumId)
        .run();
    }
    const headers = { cookie: "guest_name=Zoe" };

    const first = await (await exports.default.fetch(`${ORIGIN}/e/${token}?fragment=1&album=${album!.id}&limit=2`, { headers })).text();
    expect(first).toContain("photos/8-d/thumb");
    expect(first).toContain("photos/8-c/thumb");
    expect(first).not.toContain("photos/8-b/thumb");
    expect(first).not.toContain("photos/8-a/thumb");
    expect(first).toContain('data-total="3"');
    const cursor = /data-cursor="([^"]*)"/.exec(first)![1]!;
    expect(cursor).not.toBe("");

    const second = await (await exports.default.fetch(`${ORIGIN}/e/${token}?fragment=1&album=${album!.id}&limit=2&after=${cursor}`, { headers })).text();
    expect(second).toContain("photos/8-a/thumb");
    expect(second).not.toContain("photos/8-b/thumb");
    expect(second).not.toContain("photos/8-c/thumb");
    expect(second).toContain('data-cursor=""');

    const all = await (await exports.default.fetch(`${ORIGIN}/e/${token}?fragment=1`, { headers })).text();
    expect(all).toContain("photos/8-b/thumb");
    expect(all).toContain('data-total="4"');
  });

  it("returns only highlighted photos with starred=1, paged like All photos", async () => {
    const token = "6".repeat(32);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    for (const [id, starredAt, at] of [["6-a", 1, 1000], ["6-b", null, 2000], ["6-c", 1, 3000], ["6-d", 1, 4000]] as const) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, starred_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)")
        .bind(id, event!.id, at, starredAt)
        .run();
    }
    const headers = { cookie: "guest_name=Zoe" };

    const first = await (await exports.default.fetch(`${ORIGIN}/e/${token}?fragment=1&starred=1&limit=2`, { headers })).text();
    expect(first).toContain("photos/6-d/thumb");
    expect(first).toContain("photos/6-c/thumb");
    expect(first).not.toContain("photos/6-b/thumb");
    expect(first).not.toContain("photos/6-a/thumb");
    expect(first).toContain('data-total="3"');
    expect(first).toContain('data-highlights="1"');
    const cursor = /data-cursor="([^"]*)"/.exec(first)![1]!;
    expect(cursor).not.toBe("");

    const second = await (await exports.default.fetch(`${ORIGIN}/e/${token}?fragment=1&starred=1&limit=2&after=${cursor}`, { headers })).text();
    expect(second).toContain("photos/6-a/thumb");
    expect(second).not.toContain("photos/6-b/thumb");
    expect(second).not.toContain("photos/6-c/thumb");
    expect(second).toContain('data-cursor=""');

    const all = await (await exports.default.fetch(`${ORIGIN}/e/${token}?fragment=1`, { headers })).text();
    expect(all).toContain("photos/6-b/thumb");
    expect(all).toContain('data-total="4"');
  });

  it("is not available for an unknown event", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/e/${"0".repeat(32)}?fragment=1`);
    expect(res.status).toBe(404);
  });
});
