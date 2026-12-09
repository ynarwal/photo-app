import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { eventStats } from "../src/index";

const ORIGIN = "https://example.com";
const TOKEN = "e5".repeat(16);
const HOUR = 3600_000;
const DAY = 86400_000 * 20000;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function seed() {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("stats@example.com", "Stats party", "2026-08-01", TOKEN, Date.now())
    .first<{ id: number }>();
  const id = row!.id;
  const photos: [string, string, number, number][] = [
    ["p1", "Ann", 9 * HOUR, 1],
    ["p2", "Ann", 9 * HOUR + 5, 1],
    ["p3", "Bob", 14 * HOUR, 1],
    ["p4", "Cy", 14 * HOUR, 0],
  ];
  for (const [pid, name, at, approved] of photos) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, ?, 'image/jpeg', ?, ?)")
      .bind(pid, id, name, DAY + at, approved)
      .run();
  }
  await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES ('p1', 'Bob', 1), ('p3', 'Ann', 1), ('p4', 'Ann', 1)").run();
  await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES ('p1', 'Bob', 'hi', 1), ('p4', 'Ann', 'hidden', 1)").run();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("s-stats"), "stats@example.com", Date.now() + HOUR)
    .run();
  return id;
}

describe("event stats", () => {
  it("counts guests, photos, likes, comments, top uploaders and hours", async () => {
    const id = await seed();
    const stats = await eventStats(env, id);
    expect(stats).toMatchObject({ guests: 2, photos: 3, likes: 2, comments: 1 });
    expect(stats.top).toEqual([
      { name: "Ann", photos: 2 },
      { name: "Bob", photos: 1 },
    ]);
    expect(stats.hours).toHaveLength(24);
    expect(stats.hours[9]).toBe(2);
    expect(stats.hours[14]).toBe(1);
    expect(stats.hours.reduce((a, b) => a + b)).toBe(3);

    const page = await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: "session=s-stats" } });
    const body = await page.text();
    expect(body).toContain('<span id="stat-photos">3</span>');
    expect(body).toContain("<svg");

    const guest = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Ann" } });
    expect(await guest.text()).not.toContain('id="stats"');
  });
});
