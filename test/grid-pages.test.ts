import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { photosStatement } from "../src/event-page";
import type { EventRow } from "../src/expiry";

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
    const result = await photosStatement(env, event!, "Zoe", "gid", true, "newest", "", false, 0).all();
    expect(result.results.length).toBe(PAGE_SIZE);
    expect(result.meta.rows_read).toBeLessThan(1000);
  });
});

const tileCount =(html: string) => html.split("<figure").length - 1;

describe("grid pages", () => {
  it("renders the first page, counts all photos, and serves the rest by offset", async () => {
    await seed();
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    expect(tileCount(page)).toBe(PAGE_SIZE);
    expect(page).toContain('data-total="130"');
    expect(page).toContain('aria-label="130 photos"');
    expect(page).toContain("photos/8-130/thumb");
    expect(page).not.toContain("photos/8-10/thumb");

    const rest = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?fragment=1&offset=${PAGE_SIZE}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    expect(tileCount(rest)).toBe(PHOTO_COUNT - PAGE_SIZE);
    expect(rest).toContain("photos/8-10/thumb");
    expect(rest).not.toContain("photos/8-130/thumb");
    expect(rest).toContain('data-total="130"');
  });

  it("draws the heart once and points every tile at it", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    const heartPath = "M12 20s-7-4.4-9-9.2";
    expect(page.split(heartPath).length - 1).toBe(1);
    expect(page.split('<use href="#icon-heart"').length - 1).toBeGreaterThanOrEqual(PAGE_SIZE);
  });
});
