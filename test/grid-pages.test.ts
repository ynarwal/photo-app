import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { photosStatement } from "../src/features/event-page/queries";
import type { EventRow } from "../src/core/event";

const ORIGIN = "https://example.com";
const TOKEN = "8".repeat(32);
const PHOTO_COUNT = 130;
const PAGE_SIZE = 120;

async function seed() {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Party", "2026-06-01", TOKEN, Date.now())
    .run();
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
  const inserts = [];
  for (let i = 1; i <= PHOTO_COUNT; i++) {
    inserts.push(
      env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)").bind(`8-${i}`, event!.id, 1000 + i),
    );
  }
  await env.DB.batch(inserts);
}

describe("grid page query cost", () => {
  it("reads only about the rows it returns", async () => {
    const token = "9".repeat(32);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h2@example.com", "Big", "2026-06-01", token, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT * FROM events WHERE share_token = ?").bind(token).first<EventRow>();
    const inserts = [];
    for (let i = 1; i <= 600; i++) {
      inserts.push(env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)").bind(`9-${i}`, event!.id, 1000 + i));
      inserts.push(env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, 'Bob', 1)").bind(`9-${i}`));
    }
    await env.DB.batch(inserts);
    const result = await photosStatement(env, event!, { guestId: "gid", name: "Zoe", seesEveryone: true }, { sort: "newest", by: "", mine: false, tab: null }, null).all();
    expect(result.results.length).toBe(PAGE_SIZE);
    expect(result.meta.rows_read).toBeLessThan(1000);
  });
});

const tileCount = (html: string) => html.split("<figure").length - 1;
const cursorOf = (html: string) => /data-cursor="([^"]*)"/.exec(html)![1]!;

describe("grid pages", () => {
  it("renders the first page, counts all photos, and serves the rest after the last tile", async () => {
    await seed();
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    expect(tileCount(page)).toBe(PAGE_SIZE);
    expect(page).toContain('data-total="130"');
    expect(page).toContain('aria-label="130 photos"');
    expect(page).toContain("photos/8-130/thumb");
    expect(page).not.toContain("photos/8-10/thumb");

    const rest = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?fragment=1&after=${cursorOf(page)}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    expect(tileCount(rest)).toBe(PHOTO_COUNT - PAGE_SIZE);
    expect(rest).toContain("photos/8-10/thumb");
    expect(rest).not.toContain("photos/8-130/thumb");
    expect(rest).toContain('data-total="130"');
  });

  it("serves a fragment of the requested size, capped at 600", async () => {
    const get = async (query: string) => (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?fragment=1${query}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    const small = await get("&limit=125");
    expect(tileCount(small)).toBe(125);
    expect(cursorOf(small)).not.toBe("");
    const all = await get("&limit=100000");
    expect(tileCount(all)).toBe(PHOTO_COUNT);
    expect(cursorOf(all)).toBe("");
    expect(tileCount(await get("&limit=abc"))).toBe(PAGE_SIZE);
  });

  for (const sort of ["newest", "oldest", "liked"]) {
    it(`starts page 2 at the right photo when one is deleted after page 1 (${sort})`, async () => {
      const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
      const likes = [];
      for (let i = 5; i <= PHOTO_COUNT; i += 5) {
        likes.push(env.DB.prepare("INSERT OR IGNORE INTO likes (photo_id, guest_name, created_at) VALUES (?, 'Bob', 1)").bind(`8-${i}`));
      }
      await env.DB.batch(likes);
      const get = async (query: string) => (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?sort=${sort}${query}`, { headers: { cookie: "guest_name=Zoe" } })).text();
      const idsOf = (html: string) => [...html.matchAll(/photos\/(8-\d+)\/thumb/g)].map((m) => m[1]!);

      const page1 = await get("");
      const before = idsOf(await get(`&fragment=1&after=${cursorOf(page1)}`));
      const first = idsOf(page1);
      expect(first.length).toBe(PAGE_SIZE);

      await env.DB.prepare("DELETE FROM photos WHERE id = ? AND event_id = ?").bind(first[PAGE_SIZE - 1]!, event!.id).run();
      const after = idsOf(await get(`&fragment=1&after=${cursorOf(page1)}`));
      expect(after).toEqual(before);
      expect(after.some((id) => first.includes(id))).toBe(false);
    });
  }

  it("draws the heart once and points every tile at it", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    const heartPath = "M12 20s-7-4.4-9-9.2";
    expect(page.split(heartPath).length - 1).toBe(1);
    expect(page.split('<use href="#icon-heart"').length - 1).toBeGreaterThanOrEqual(PAGE_SIZE);
  });
});

it("never sends more than 600 tiles at once, whether asked by size or by id", async () => {
  const token = "8c".repeat(16);
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h3@example.com', 'Huge', '2026-06-01', ?, ?) RETURNING id").bind(token, Date.now()).first<{ id: number }>();
  const ids = Array.from({ length: 601 }, (_, i) => `h${i}`);
  await env.DB.batch(ids.map((id, i) => env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)").bind(id, event!.id, 1000 + i)));
  const get = async (query: string) => (await exports.default.fetch(`${ORIGIN}/e/${token}?fragment=1&${query}`, { headers: { cookie: "guest_name=Zoe" } })).text();
  const bySize = await get("limit=100000");
  expect(tileCount(bySize)).toBe(600);
  expect(cursorOf(bySize)).not.toBe("");
  expect(tileCount(await get(`ids=${ids.join(",")}`))).toBe(600);
});
